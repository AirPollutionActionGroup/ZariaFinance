package com.ngo.finance.paymentMaster.repository;

import com.ngo.finance.paymentMaster.entity.AccountGroup;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AccountGroupRepository extends JpaRepository<AccountGroup, Long> {
}
