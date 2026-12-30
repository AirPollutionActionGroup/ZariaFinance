package com.ngo.finance.paymentMaster.service;

import com.ngo.finance.common.enums.ContributionType;
import com.ngo.finance.paymentMaster.entity.AccountGroup;
import com.ngo.finance.paymentMaster.entity.AccountLedger;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * The chart of accounts in memory: groups and ledgers with the tree questions the
 * rules ask (a group's nature, whether a ledger is cash / bank, …). The same
 * rules as the frontend's accountStore.js, so both give the same answers.
 *
 * Accounts are looked up by their id as text ("123"), the form the API and the
 * vouchers use; {@link #key} and {@link #id} convert. The built-in groups the rules
 * need (Bank Accounts, Cash-in-Hand, …) are found by name: they are locked, so
 * their names don't change.
 */
public final class Chart {

    public static final String ASSETS = "ASSETS";
    public static final String LIABILITIES = "LIABILITIES";
    public static final String INCOME = "INCOME";
    public static final String EXPENSES = "EXPENSES";
    public static final List<String> NATURES = List.of(ASSETS, LIABILITIES, INCOME, EXPENSES);
    public static final List<String> BOOKS = List.of("LC", "FC");

    public static final String BANK = "bank";
    public static final String PARTY = "party";

    /** Built-in group names the rules look for. */
    public static final String CASH_IN_HAND = "Cash-in-Hand";
    public static final String BANK_ACCOUNTS = "Bank Accounts";
    public static final String BANK_OD = "Bank OD A/c";
    public static final String SUNDRY_DEBTORS = "Sundry Debtors";
    public static final String SUNDRY_CREDITORS = "Sundry Creditors";
    public static final String CURRENT_LIABILITIES = "Current Liabilities";

    private static final Map<String, String> EXTRA_BY_GROUP = Map.of(
            BANK_ACCOUNTS, BANK,
            BANK_OD, BANK,
            SUNDRY_DEBTORS, PARTY,
            SUNDRY_CREDITORS, PARTY);

    private static final Set<String> CASH_BANK_GROUPS = Set.of(CASH_IN_HAND, BANK_ACCOUNTS, BANK_OD);

    private final List<AccountGroup> groups;
    private final List<AccountLedger> ledgers;
    private final Map<String, AccountGroup> groupById = new LinkedHashMap<>();
    private final Map<String, AccountLedger> ledgerById = new LinkedHashMap<>();
    /** The book this chart is limited to, or null for both. */
    private final String book;

    public Chart(List<AccountGroup> groups, List<AccountLedger> ledgers) {
        this(groups, ledgers, null);
    }

    private Chart(List<AccountGroup> groups, List<AccountLedger> ledgers, String book) {
        this.groups = new ArrayList<>(groups);
        this.ledgers = new ArrayList<>(ledgers);
        this.book = book;
        groups.forEach(g -> groupById.put(key(g.getId()), g));
        ledgers.forEach(l -> ledgerById.put(key(l.getId()), l));
    }

    /** An account id as the API and the chart give it: "123"; null for null. */
    public static String key(Long id) {
        return id == null ? null : String.valueOf(id);
    }

    /** An id given as text → the account id; null for blank or not a number. */
    public static Long id(String key) {
        if (key == null || !key.matches("^[0-9]{1,18}$")) return null;
        return Long.valueOf(key);
    }

    /** The built-in group with this name, if g is it. */
    private static boolean isBuiltIn(AccountGroup g, String name) {
        return g.isBuiltIn() && name.equals(g.getName());
    }

    /** value is one of list (false for null: List.of(...).contains(null) throws). */
    public static boolean in(List<String> list, String value) {
        return value != null && list.contains(value);
    }

    /** The entity value for a book name ("LC" / "FC"); null for none or an unknown name. */
    public static ContributionType toBook(String book) {
        return isBook(book) ? ContributionType.valueOf(book) : null;
    }

    /** The book name ("LC" / "FC") of an entity value; null for a built-in (no book). */
    public static String bookName(ContributionType book) {
        return book == null ? null : book.name();
    }

    public static boolean isBook(String book) {
        return book != null && BOOKS.contains(book);
    }

    public static boolean isRevenueNature(String nature) {
        return INCOME.equals(nature) || EXPENSES.equals(nature);
    }

    /** The side a balance normally sits on for a nature. */
    public static String defaultSide(String nature) {
        return LIABILITIES.equals(nature) || INCOME.equals(nature) ? "Cr" : "Dr";
    }

    /** One book's chart: the built-ins plus that book's groups and ledgers. */
    public Chart forBook(String b) {
        return new Chart(
                groups.stream().filter(g -> g.getBook() == null || bookName(g.getBook()).equals(b)).toList(),
                ledgers.stream().filter(l -> l.getBook() == null || bookName(l.getBook()).equals(b)).toList(),
                b);
    }

    public String book() {
        return book;
    }

    public List<AccountGroup> groups() {
        return groups;
    }

    public List<AccountLedger> ledgers() {
        return ledgers;
    }

    public AccountGroup group(String id) {
        return id == null ? null : groupById.get(id);
    }

    public AccountLedger ledger(String id) {
        return id == null ? null : ledgerById.get(id);
    }

    public void add(AccountGroup g) {
        groups.add(g);
        groupById.put(key(g.getId()), g);
    }

    public void add(AccountLedger l) {
        ledgers.add(l);
        ledgerById.put(key(l.getId()), l);
    }

    /** The group and every group above it, nearest first. */
    public List<AccountGroup> lineage(String groupId) {
        List<AccountGroup> chain = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        AccountGroup current = group(groupId);
        while (current != null && seen.add(key(current.getId()))) {
            chain.add(current);
            current = current.getParentId() == null ? null : group(key(current.getParentId()));
        }
        return chain;
    }

    /** A group's nature, taken from its primary group. */
    public String natureOfGroup(String groupId) {
        List<AccountGroup> chain = lineage(groupId);
        return chain.isEmpty() ? null : chain.get(chain.size() - 1).getNature();
    }

    public String natureOfLedger(AccountLedger l) {
        return l.getGroupId() != null ? natureOfGroup(key(l.getGroupId())) : l.getNature();
    }

    /** Which extra fields a ledger under this group has: bank, party or none (null). */
    public String extraKindOf(String groupId) {
        for (AccountGroup g : lineage(groupId)) {
            String kind = g.isBuiltIn() ? EXTRA_BY_GROUP.get(g.getName()) : null;
            if (kind != null) return kind;
        }
        return null;
    }

    /** True when groupId is the built-in group named builtInName or sits somewhere under it. */
    public boolean isUnderBuiltIn(String groupId, String builtInName) {
        return lineage(groupId).stream().anyMatch(g -> isBuiltIn(g, builtInName));
    }

    /** A ledger under Cash-in-Hand, Bank Accounts or Bank OD A/c. */
    public boolean isCashOrBank(AccountLedger l) {
        return l != null && l.getGroupId() != null
                && lineage(key(l.getGroupId())).stream().anyMatch(g -> g.isBuiltIn() && CASH_BANK_GROUPS.contains(g.getName()));
    }

    public boolean isCashOrBank(String ledgerId) {
        return isCashOrBank(ledger(ledgerId));
    }

    /** A ledger under Cash-in-Hand (so the mode must be Cash). */
    public boolean isCash(String ledgerId) {
        AccountLedger l = ledger(ledgerId);
        return l != null && l.getGroupId() != null && isUnderBuiltIn(key(l.getGroupId()), CASH_IN_HAND);
    }

    /** A ledger that holds money owed: anything under Current Liabilities. */
    public boolean isPayable(String ledgerId) {
        AccountLedger l = ledger(ledgerId);
        return l != null && l.getGroupId() != null && isUnderBuiltIn(key(l.getGroupId()), CURRENT_LIABILITIES);
    }

    /** Ids of the group and every group under it. */
    public Set<String> subtreeIds(String groupId) {
        Set<String> ids = new HashSet<>();
        ids.add(groupId);
        boolean grew = true;
        while (grew) {
            grew = false;
            for (AccountGroup g : groups) {
                if (g.getParentId() != null && ids.contains(key(g.getParentId())) && ids.add(key(g.getId()))) grew = true;
            }
        }
        return ids;
    }

    /** Lower case, single spaces: how names are compared. */
    public static String norm(String s) {
        return s == null ? "" : s.trim().replaceAll("\\s+", " ").toLowerCase();
    }

    /** Names are unique across all groups and ledgers of the chart → the name already holding it, or null. */
    public String nameTakenBy(String newName, String selfId) {
        String name = norm(newName);
        if (name.isEmpty()) return null;
        for (AccountGroup g : groups) {
            if (!key(g.getId()).equals(selfId) && norm(g.getName()).equals(name)) return g.getName();
        }
        for (AccountLedger l : ledgers) {
            if (!key(l.getId()).equals(selfId) && norm(l.getName()).equals(name)) return l.getName();
        }
        return null;
    }
}
