package com.ngo.finance.userRegister.service;

import com.ngo.finance.userRegister.dto.request.CreateUserRegisterRequest;
import com.ngo.finance.userRegister.dto.response.UserRegisterResponse;
import java.util.List;

public interface UserRegisterService {

    UserRegisterResponse register(CreateUserRegisterRequest request);

    boolean usernameExists(String username);

    List<UserRegisterResponse> listAll();

    UserRegisterResponse getById(Long id);

    UserRegisterResponse approve(Long id);

    UserRegisterResponse reject(Long id);

    UserRegisterResponse login(String username, String password);
}
