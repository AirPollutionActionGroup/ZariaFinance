package com.ngo.finance.userRegister.api;

import com.ngo.finance.userRegister.dto.request.LoginRequestDto;
import com.ngo.finance.userRegister.dto.response.UserRegisterResponse;
import com.ngo.finance.userRegister.service.UserRegisterService;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/userLogin")
public class UserLoginController {

    private final UserRegisterService userRegisterService;

    @PostMapping
    public ResponseEntity<UserRegisterResponse> login(@Valid @RequestBody LoginRequestDto loginRequest) {
        UserRegisterResponse user =
                userRegisterService.login(loginRequest.getUsername(), loginRequest.getPassword());
        return ResponseEntity.status(HttpStatus.OK).body(user);
    }

}
