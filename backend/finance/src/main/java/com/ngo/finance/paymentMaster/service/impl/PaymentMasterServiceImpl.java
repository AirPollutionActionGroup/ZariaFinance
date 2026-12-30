package com.ngo.finance.paymentMaster.service.impl;

import com.ngo.finance.common.exception.ValidationException;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.Bank;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.BatchResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.ClearBookResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.CreateLedgersResult;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.FailedLedger;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.GroupView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerForm;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.LedgerView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.MasterView;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.Party;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadRequest;
import com.ngo.finance.paymentMaster.dto.PaymentMasterDtos.UploadResult;
import com.ngo.finance.paymentMaster.entity.AccountGroup;
import com.ngo.finance.paymentMaster.entity.AccountLedger;
import com.ngo.finance.paymentMaster.repository.AccountGroupRepository;
import com.ngo.finance.paymentMaster.repository.AccountLedgerRepository;
import com.ngo.finance.paymentMaster.service.AccountsLock;
import com.ngo.finance.paymentMaster.service.Chart;
import com.ngo.finance.paymentMaster.service.PaymentMasterService;
import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * The Payment Master's rules, as in the frontend's accountStore.js: names are unique
 * per book (groups and ledgers together), built-ins are locked, a primary group has a
 * nature, income / expense ledgers have no opening balance, a group can't sit under
 * itself, and a ledger used in vouchers can't be deleted.
 */
@Service
@RequiredArgsConstructor
public class PaymentMasterServiceImpl implements PaymentMasterService {

    private static final Pattern PAN = Pattern.compile("^[A-Z]{5}[0-9]{4}[A-Z]$");
    private static final Pattern GSTIN = Pattern.compile("^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$");
    private static final Pattern IFSC = Pattern.compile("^[A-Z]{4}0[A-Z0-9]{6}$");
    private static final Pattern ACCOUNT_NUMBER = Pattern.compile("^[0-9]{6,18}$");

    private final AccountGroupRepository groupRepository;
    private final AccountLedgerRepository ledgerRepository;
    private final AccountsLock lock;

    // ── Reads ──────────────────────────────────────────────────────────────

    @Override
    @Transactional(readOnly = true)
    public MasterView getMaster() {
        Chart chart = loadChart();
        return new MasterView(
                chart.groups().stream().map(PaymentMasterServiceImpl::view).toList(),
                chart.ledgers().stream().map(l -> view(chart, l)).toList(),
                usedLedgerIds().stream().map(Chart::key).toList());
    }

    /** Ids of the ledgers vouchers use (those can't be deleted). */
    private Set<Long> usedLedgerIds() {
        Set<Long> ids = new HashSet<>();
        ledgerRepository.findUsedLedgerIds().forEach(n -> ids.add(((Number) n).longValue()));
        return ids;
    }

    @Override
    @Transactional(readOnly = true)
    public Chart loadChart() {
        return new Chart(groupRepository.findAll(), ledgerRepository.findAll());
    }

    // ── Groups ─────────────────────────────────────────────────────────────

    @Override
    @Transactional
    public GroupView createGroup(GroupForm form) {
        lock.acquire();
        Chart chart = bookChart(loadChart(), form.book());
        throwIfAny(validateGroup(chart, form, null));
        AccountGroup g = new AccountGroup();
        g.setBook(Chart.toBook(chart.book()));
        g.setCreatedBy(form.actor());
        applyGroup(g, form);
        return view(groupRepository.save(g));
    }

    @Override
    @Transactional
    public GroupView updateGroup(String id, GroupForm form) {
        lock.acquire();
        Chart all = loadChart();
        AccountGroup g = all.group(id);
        if (g == null) throw invalid("form", "This group no longer exists.");
        Chart chart = all.forBook(g.getBook() == null ? "LC" : Chart.bookName(g.getBook()));
        throwIfAny(validateGroup(chart, form, id));
        applyGroup(g, form);
        g.setUpdatedBy(form.actor());
        return view(groupRepository.save(g));
    }

    @Override
    @Transactional
    public void deleteGroup(String id) {
        lock.acquire();
        Chart chart = loadChart();
        AccountGroup g = chart.group(id);
        String blocker = g == null ? "This group no longer exists."
                : g.isBuiltIn() ? "Built-in groups can’t be deleted."
                : chart.groups().stream().anyMatch(x -> id.equals(Chart.key(x.getParentId()))) ? "Move or delete its sub-groups first."
                : chart.ledgers().stream().anyMatch(l -> id.equals(Chart.key(l.getGroupId()))) ? "Move or delete its ledgers first."
                : null;
        if (blocker != null) throw invalid("form", blocker);
        groupRepository.delete(g);
    }

    static Map<String, String> validateGroup(Chart chart, GroupForm form, String selfId) {
        Map<String, String> errors = new LinkedHashMap<>();
        AccountGroup self = chart.group(selfId);
        if (self != null && self.isBuiltIn()) errors.put("form", "Built-in groups are locked.");
        if (blank(form.name())) errors.put("name", "Enter a group name.");
        String taken = chart.nameTakenBy(form.name(), selfId);
        if (taken != null) errors.put("name", "\"" + taken + "\" is already used by another group or ledger.");

        String parentId = blank(form.parentId()) ? null : form.parentId();
        if (parentId != null) {
            if (chart.group(parentId) == null) errors.put("parentId", "Choose a group from the list.");
            else if (selfId != null && chart.subtreeIds(selfId).contains(parentId)) {
                errors.put("parentId", "A group cannot sit under itself or one of its own sub-groups.");
            }
        } else if (!Chart.in(Chart.NATURES, form.nature())) {
            errors.put("nature", "Choose the nature of the group.");
        } else if (Chart.isRevenueNature(form.nature()) && !Chart.in(List.of("yes", "no"), form.affectsGrossProfit())) {
            errors.put("affectsGrossProfit", "Say whether this group affects gross profit.");
        }

        // Moving a group into income / expenses would leave opening balances on ledgers that can't have one.
        if (selfId != null && !errors.containsKey("parentId") && !errors.containsKey("nature")) {
            String nextNature = parentId != null ? chart.natureOfGroup(parentId) : form.nature();
            if (Chart.isRevenueNature(nextNature)) {
                Set<String> ids = chart.subtreeIds(selfId);
                chart.ledgers().stream()
                        .filter(l -> ids.contains(Chart.key(l.getGroupId())) && l.getOpeningBalance().signum() != 0)
                        .findFirst()
                        .ifPresent(l -> errors.put("parentId", "\"" + l.getName()
                                + "\" under this group has an opening balance; income and expense ledgers can't have one."));
            }
        }
        return errors;
    }

    private static void applyGroup(AccountGroup g, GroupForm form) {
        String parentId = blank(form.parentId()) ? null : form.parentId();
        g.setName(cleanName(form.name()));
        g.setParentId(Chart.id(parentId));
        g.setNature(parentId == null ? form.nature() : null);
        g.setAffectsGrossProfit(parentId == null && Chart.isRevenueNature(form.nature())
                ? "yes".equals(form.affectsGrossProfit()) : null);
    }

    // ── Ledgers ────────────────────────────────────────────────────────────

    @Override
    @Transactional
    public LedgerView createLedger(LedgerForm form) {
        lock.acquire();
        Chart all = loadChart();
        AccountLedger l = insertLedger(all, form);
        all.add(l);
        return view(all, l);
    }

    private AccountLedger insertLedger(Chart all, LedgerForm form) {
        Chart chart = bookChart(all, form.book());
        throwIfAny(validateLedger(chart, form, null));
        AccountLedger l = new AccountLedger();
        l.setBook(Chart.toBook(chart.book()));
        l.setCreatedBy(form.actor());
        applyLedger(chart, l, form);
        return ledgerRepository.save(l);
    }

    @Override
    @Transactional
    public LedgerView updateLedger(String id, LedgerForm form) {
        lock.acquire();
        Chart all = loadChart();
        AccountLedger l = all.ledger(id);
        if (l == null) throw invalid("form", "This ledger no longer exists.");
        Chart chart = all.forBook(l.getBook() == null ? "LC" : Chart.bookName(l.getBook()));
        throwIfAny(validateLedger(chart, form, id));
        applyLedger(chart, l, form);
        l.setUpdatedBy(form.actor());
        return view(all, ledgerRepository.save(l));
    }

    @Override
    @Transactional
    public CreateLedgersResult createLedgers(List<LedgerForm> forms) {
        lock.acquire();
        Chart all = loadChart();
        List<AccountLedger> created = new ArrayList<>();
        List<FailedLedger> failed = new ArrayList<>();
        for (LedgerForm form : forms == null ? List.<LedgerForm>of() : forms) {
            try {
                AccountLedger l = insertLedger(all, form);
                all.add(l);
                created.add(l);
            } catch (ValidationException e) {
                failed.add(new FailedLedger(form, e.getMessage()));
            }
        }
        return new CreateLedgersResult(created.stream().map(l -> view(all, l)).toList(), failed);
    }

    @Override
    @Transactional
    public void deleteLedger(String id) {
        lock.acquire();
        Long ledgerId = Chart.id(id);
        AccountLedger l = ledgerId == null ? null : ledgerRepository.findById(ledgerId).orElse(null);
        String blocker = l == null ? "This ledger no longer exists."
                : l.isBuiltIn() ? "Built-in ledgers can’t be deleted."
                : usedLedgerIds().contains(ledgerId) ? "It is used in vouchers; cancel or change those first."
                : null;
        if (blocker != null) throw invalid("form", blocker);
        ledgerRepository.delete(l);
    }

    static Map<String, String> validateLedger(Chart chart, LedgerForm form, String selfId) {
        Map<String, String> errors = new LinkedHashMap<>();
        AccountLedger self = chart.ledger(selfId);
        if (self != null && self.isBuiltIn()) errors.put("form", "Built-in ledgers are locked.");
        if (blank(form.name())) errors.put("name", "Enter a ledger name.");
        String taken = chart.nameTakenBy(form.name(), selfId);
        if (taken != null) errors.put("name", "\"" + taken + "\" is already used by another group or ledger.");

        if (blank(form.groupId())) errors.put("groupId", "Choose the group this ledger sits under.");
        else if (chart.group(form.groupId()) == null) errors.put("groupId", "Choose a group from the list.");

        String nature = blank(form.groupId()) ? null : chart.natureOfGroup(form.groupId());
        BigDecimal amount = openingAmount(form.openingBalance());
        if (amount == null || amount.signum() < 0) errors.put("openingBalance", "Enter an amount of zero or more.");
        else if (Chart.isRevenueNature(nature) && amount.signum() != 0) {
            errors.put("openingBalance", "Income and expense ledgers have no opening balance.");
        }
        if ((amount == null || amount.signum() != 0) && !Chart.in(List.of("Dr", "Cr"), form.drCr())) {
            errors.put("drCr", "Choose Dr or Cr.");
        }

        String kind = blank(form.groupId()) ? null : chart.extraKindOf(form.groupId());
        if (Chart.BANK.equals(kind) && form.bank() != null) {
            if (!blank(form.bank().ifsc()) && !IFSC.matcher(up(form.bank().ifsc())).matches()) {
                errors.put("bank.ifsc", "IFSC is 11 characters, like HDFC0001234.");
            }
            if (!blank(form.bank().accountNumber()) && !ACCOUNT_NUMBER.matcher(form.bank().accountNumber().trim()).matches()) {
                errors.put("bank.accountNumber", "Account number is 6 to 18 digits.");
            }
        }
        if (Chart.PARTY.equals(kind) && form.party() != null) {
            if (!blank(form.party().gstin()) && !GSTIN.matcher(up(form.party().gstin())).matches()) {
                errors.put("party.gstin", "GSTIN is 15 characters, like 27ABCDE1234F1Z5.");
            }
            if (!blank(form.party().pan()) && !PAN.matcher(up(form.party().pan())).matches()) {
                errors.put("party.pan", "PAN is 10 characters, like ABCDE1234F.");
            }
        }
        return errors;
    }

    private static void applyLedger(Chart chart, AccountLedger l, LedgerForm form) {
        String nature = chart.natureOfGroup(form.groupId());
        String kind = chart.extraKindOf(form.groupId());
        BigDecimal amount = Chart.isRevenueNature(nature) ? BigDecimal.ZERO : openingAmount(form.openingBalance());
        l.setName(cleanName(form.name()));
        l.setGroupId(Chart.id(form.groupId()));
        l.setOpeningBalance(amount.setScale(2, java.math.RoundingMode.HALF_UP));
        l.setDrCr(amount.signum() == 0 ? Chart.defaultSide(nature) : form.drCr());
        Bank bank = Chart.BANK.equals(kind) ? form.bank() : null;
        l.setBankHolder(bank == null ? null : trim(bank.holder()));
        l.setBankAccountNumber(bank == null ? null : trim(bank.accountNumber()));
        l.setBankIfsc(bank == null ? null : up(bank.ifsc()));
        l.setBankBranch(bank == null ? null : trim(bank.branch()));
        Party party = Chart.PARTY.equals(kind) ? form.party() : null;
        l.setPartyGstin(party == null ? null : up(party.gstin()));
        l.setPartyPan(party == null ? null : up(party.pan()));
        l.setPartyBillByBill(party == null ? null : Boolean.TRUE.equals(party.billByBill()));
    }

    /** '1,250.50' → 1250.50; '' or null → 0; not a number → null. */
    static BigDecimal openingAmount(Object value) {
        String raw = value == null ? "" : String.valueOf(value).replace(",", "").trim();
        if (raw.isEmpty()) return BigDecimal.ZERO;
        try {
            return new BigDecimal(raw);
        } catch (NumberFormatException e) {
            return null;
        }
    }

    // ── Clearing, imports, uploads ─────────────────────────────────────────

    @Override
    @Transactional
    public ClearBookResult clearBook(String book) {
        lock.acquire();
        return clear(loadChart(), book);
    }

    /** Remove the book's own groups and ledgers; a ledger used in vouchers stays, with the groups above it. */
    private ClearBookResult clear(Chart all, String book) {
        if (!Chart.isBook(book)) throw invalid("form", "Choose the book (LC or FC).");
        Set<Long> used = usedLedgerIds();
        List<AccountLedger> ledgers = all.ledgers().stream().filter(l -> !l.isBuiltIn() && book.equals(Chart.bookName(l.getBook()))).toList();
        List<AccountLedger> kept = ledgers.stream().filter(l -> used.contains(l.getId())).toList();
        Set<Long> keptGroups = new HashSet<>();
        kept.forEach(l -> all.lineage(Chart.key(l.getGroupId())).forEach(g -> keptGroups.add(g.getId())));
        List<Long> ledgerIds = ledgers.stream().filter(l -> !used.contains(l.getId())).map(AccountLedger::getId).toList();
        List<Long> groupIds = all.groups().stream()
                .filter(g -> !g.isBuiltIn() && book.equals(Chart.bookName(g.getBook())) && !keptGroups.contains(g.getId()))
                .map(AccountGroup::getId).toList();
        // One statement each, so a group and its sub-groups go together.
        if (!ledgerIds.isEmpty()) ledgerRepository.deleteAllByIdInBatch(ledgerIds);
        if (!groupIds.isEmpty()) groupRepository.deleteAllByIdInBatch(groupIds);
        return new ClearBookResult(groupIds.size(), ledgerIds.size(), kept.size());
    }

    @Override
    @Transactional
    public BatchResult applyBatch(BatchRequest req) {
        lock.acquire();
        if (!Chart.isBook(req.book())) throw invalid("form", "Choose the book (LC or FC).");
        ClearBookResult cleared = Boolean.TRUE.equals(req.clear()) ? clear(loadChart(), req.book()) : null;
        Chart all = loadChart();
        Set<Long> used = usedLedgerIds();
        List<Long> remove = (req.removeLedgerIds() == null ? List.<String>of() : req.removeLedgerIds()).stream()
                .map(all::ledger)
                .filter(l -> l != null && !l.isBuiltIn() && req.book().equals(Chart.bookName(l.getBook())) && !used.contains(l.getId()))
                .map(AccountLedger::getId).toList();
        if (!remove.isEmpty()) ledgerRepository.deleteAllByIdInBatch(remove);
        Set<Long> removed = new HashSet<>(remove);
        Chart chart = new Chart(all.groups(),
                all.ledgers().stream().filter(l -> !removed.contains(l.getId())).toList()).forBook(req.book());

        // The browser names its new groups with ids of its own; this maps them to the saved ones.
        Map<String, String> newIds = new LinkedHashMap<>();
        int groups = 0;
        for (GroupView g : req.groups() == null ? List.<GroupView>of() : req.groups()) {
            String parentId = g.parentId() == null ? null : newIds.getOrDefault(g.parentId(), g.parentId());
            String taken = chart.nameTakenBy(g.name(), null);
            if (blank(g.name()) || taken != null) throw invalid("form", "\"" + g.name() + "\" is already in the chart. Plan the import again.");
            if (parentId != null && chart.group(parentId) == null) throw invalid("form", "A group above \"" + g.name() + "\" is missing. Plan the import again.");
            if (parentId == null && !Chart.in(Chart.NATURES, g.nature())) throw invalid("form", "\"" + g.name() + "\" needs a nature.");
            AccountGroup e = AccountGroup.builder().name(cleanName(g.name())).parentId(Chart.id(parentId))
                    .nature(parentId == null ? g.nature() : null)
                    .affectsGrossProfit(parentId == null && Chart.isRevenueNature(g.nature()) ? Boolean.TRUE.equals(g.affectsGrossProfit()) : null)
                    .book(Chart.toBook(req.book())).build();
            e.setCreatedBy(req.actor());
            groupRepository.save(e);
            chart.add(e);
            if (g.id() != null) newIds.put(g.id(), Chart.key(e.getId()));
            groups++;
        }
        int ledgers = 0;
        for (LedgerView given : req.ledgers() == null ? List.<LedgerView>of() : req.ledgers()) {
            String groupId = given.groupId() == null ? null : newIds.getOrDefault(given.groupId(), given.groupId());
            LedgerView l = withGroup(given, groupId, req.book());
            if (blank(l.name()) || chart.nameTakenBy(l.name(), null) != null) throw invalid("form", "\"" + l.name() + "\" is already in the chart. Plan the import again.");
            if (chart.group(l.groupId()) == null) throw invalid("form", "The group of \"" + l.name() + "\" is missing. Plan the import again.");
            AccountLedger e = ledgerEntity(chart, l, req.book());
            e.setCreatedBy(req.actor());
            ledgerRepository.save(e);
            chart.add(e);
            ledgers++;
        }
        return new BatchResult(groups, ledgers, remove.size(), cleared);
    }

    @Override
    @Transactional
    public UploadResult upload(UploadRequest req) {
        lock.acquire();
        Chart all = loadChart();
        // Browser id → the server's id, for every account sent: built-ins and accounts of the same
        // name are matched to the server's, new ones get the id they are saved with.
        Map<String, String> idMap = new LinkedHashMap<>();
        int groups = 0;
        int ledgers = 0;
        int skipped = 0;

        List<GroupView> given = req.groups() == null ? List.of() : req.groups();
        given.stream().filter(g -> Boolean.TRUE.equals(g.builtIn())).forEach(g -> all.groups().stream()
                .filter(x -> x.isBuiltIn() && Chart.norm(x.getName()).equals(Chart.norm(g.name()))).findFirst()
                .ifPresent(x -> idMap.put(g.id(), Chart.key(x.getId()))));

        // Parents first: keep going while some group's parent has been placed.
        List<GroupView> pending = new ArrayList<>(given);
        pending.removeIf(g -> Boolean.TRUE.equals(g.builtIn()) || g.id() == null || idMap.containsKey(g.id()));
        boolean progress = true;
        while (!pending.isEmpty() && progress) {
            progress = false;
            for (var it = pending.iterator(); it.hasNext();) {
                GroupView g = it.next();
                String parentId = g.parentId() == null ? null : idMap.getOrDefault(g.parentId(), g.parentId());
                if (g.parentId() != null && (parentId == null || all.group(parentId) == null)) continue;
                it.remove();
                progress = true;
                String book = Chart.isBook(g.book()) ? g.book() : "LC";
                Chart chart = all.forBook(book);
                AccountGroup same = chart.groups().stream()
                        .filter(x -> Chart.norm(x.getName()).equals(Chart.norm(g.name()))).findFirst().orElse(null);
                if (same != null) {
                    idMap.put(g.id(), Chart.key(same.getId()));
                    continue;
                }
                if (blank(g.name()) || chart.nameTakenBy(g.name(), null) != null
                        || (parentId == null && !Chart.in(Chart.NATURES, g.nature()))) {
                    skipped++;
                    continue;
                }
                AccountGroup e = AccountGroup.builder().name(cleanName(g.name())).parentId(Chart.id(parentId))
                        .nature(parentId == null ? g.nature() : null)
                        .affectsGrossProfit(parentId == null ? g.affectsGrossProfit() : null).book(Chart.toBook(book)).build();
                groupRepository.save(e);
                all.add(e);
                idMap.put(g.id(), Chart.key(e.getId()));
                groups++;
            }
        }
        skipped += pending.size();

        for (LedgerView l : req.ledgers() == null ? List.<LedgerView>of() : req.ledgers()) {
            if (l.id() == null) continue;
            if (Boolean.TRUE.equals(l.builtIn())) {
                all.ledgers().stream().filter(x -> x.isBuiltIn() && Chart.norm(x.getName()).equals(Chart.norm(l.name()))).findFirst()
                        .ifPresent(x -> idMap.put(l.id(), Chart.key(x.getId())));
                continue;
            }
            String book = Chart.isBook(l.book()) ? l.book() : "LC";
            Chart chart = all.forBook(book);
            String groupId = l.groupId() == null ? null : idMap.getOrDefault(l.groupId(), l.groupId());
            AccountLedger same = chart.ledgers().stream()
                    .filter(x -> Chart.norm(x.getName()).equals(Chart.norm(l.name()))).findFirst().orElse(null);
            if (same != null) {
                idMap.put(l.id(), Chart.key(same.getId()));
                continue;
            }
            if (blank(l.name()) || chart.group(groupId) == null || chart.nameTakenBy(l.name(), null) != null) {
                skipped++;
                continue;
            }
            AccountLedger e = ledgerEntity(chart, withGroup(l, groupId, book), book);
            ledgerRepository.save(e);
            all.add(e);
            idMap.put(l.id(), Chart.key(e.getId()));
            ledgers++;
        }
        return new UploadResult(groups, ledgers, skipped, idMap);
    }

    /** The ledger as given, under groupId and in book. */
    private static LedgerView withGroup(LedgerView l, String groupId, String book) {
        return new LedgerView(l.id(), l.name(), groupId, null, l.openingBalance(), l.drCr(), book, false, l.bank(), l.party());
    }

    /** A ledger as given (an import or upload), its fields kept to what its group allows. */
    private static AccountLedger ledgerEntity(Chart chart, LedgerView l, String book) {
        String nature = chart.natureOfGroup(l.groupId());
        String kind = chart.extraKindOf(l.groupId());
        BigDecimal amount = Chart.isRevenueNature(nature) || l.openingBalance() == null || l.openingBalance().signum() < 0
                ? BigDecimal.ZERO : l.openingBalance();
        Bank bank = Chart.BANK.equals(kind) ? l.bank() : null;
        Party party = Chart.PARTY.equals(kind) ? l.party() : null;
        return AccountLedger.builder().name(cleanName(l.name())).groupId(Chart.id(l.groupId()))
                .openingBalance(amount.setScale(2, java.math.RoundingMode.HALF_UP))
                .drCr(amount.signum() == 0 || !Chart.in(List.of("Dr", "Cr"), l.drCr()) ? Chart.defaultSide(nature) : l.drCr())
                .book(Chart.toBook(book))
                .bankHolder(bank == null ? null : trim(bank.holder()))
                .bankAccountNumber(bank == null ? null : trim(bank.accountNumber()))
                .bankIfsc(bank == null ? null : up(bank.ifsc()))
                .bankBranch(bank == null ? null : trim(bank.branch()))
                .partyGstin(party == null ? null : up(party.gstin()))
                .partyPan(party == null ? null : up(party.pan()))
                .partyBillByBill(party == null ? null : Boolean.TRUE.equals(party.billByBill()))
                .build();
    }

    // ── Views and helpers ──────────────────────────────────────────────────

    private static GroupView view(AccountGroup g) {
        return new GroupView(Chart.key(g.getId()), g.getName(), Chart.key(g.getParentId()), g.getNature(), g.getAffectsGrossProfit(), Chart.bookName(g.getBook()), g.isBuiltIn());
    }

    private static LedgerView view(Chart chart, AccountLedger l) {
        String kind = l.getGroupId() == null ? null : chart.extraKindOf(Chart.key(l.getGroupId()));
        Bank bank = Chart.BANK.equals(kind)
                ? new Bank(nz(l.getBankHolder()), nz(l.getBankAccountNumber()), nz(l.getBankIfsc()), nz(l.getBankBranch())) : null;
        Party party = Chart.PARTY.equals(kind)
                ? new Party(nz(l.getPartyGstin()), nz(l.getPartyPan()), Boolean.TRUE.equals(l.getPartyBillByBill())) : null;
        return new LedgerView(Chart.key(l.getId()), l.getName(), Chart.key(l.getGroupId()), l.getNature(), l.getOpeningBalance(), l.getDrCr(),
                Chart.bookName(l.getBook()), l.isBuiltIn(), bank, party);
    }

    /** The chart a new account is checked against. */
    private static Chart bookChart(Chart all, String book) {
        if (!Chart.isBook(book)) throw invalid("form", "Choose the book (LC or FC).");
        return all.forBook(book);
    }

    private static void throwIfAny(Map<String, String> errors) {
        if (!errors.isEmpty()) {
            String message = errors.getOrDefault("form", errors.values().iterator().next());
            throw new ValidationException(message, errors);
        }
    }

    public static ValidationException invalid(String field, String message) {
        Map<String, String> errors = new LinkedHashMap<>();
        errors.put(field, message);
        return new ValidationException(message, errors);
    }

    private static boolean blank(String s) {
        return s == null || s.isBlank();
    }

    private static String cleanName(String s) {
        return s == null ? "" : s.trim().replaceAll("\\s+", " ");
    }

    private static String trim(String s) {
        return s == null ? "" : s.trim();
    }

    private static String up(String s) {
        return trim(s).toUpperCase();
    }

    private static String nz(String s) {
        return Objects.requireNonNullElse(s, "");
    }
}
