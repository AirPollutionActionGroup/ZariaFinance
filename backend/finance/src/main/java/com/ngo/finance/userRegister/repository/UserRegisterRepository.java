package com.ngo.finance.userRegister.repository;

import com.ngo.finance.userRegister.entity.UserRegister;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

@Repository
public interface UserRegisterRepository extends JpaRepository<UserRegister, Long> {

    boolean existsByEmailId(String emailId);

    boolean existsByUsername(String username);

    boolean existsByMobileNo(String mobileNo);

    Optional<UserRegister> findByUsername(String username);
}
