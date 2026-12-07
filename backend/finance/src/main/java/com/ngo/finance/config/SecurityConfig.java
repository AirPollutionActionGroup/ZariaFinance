package com.ngo.finance.config;

import java.util.List;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.cors.CorsConfiguration;
import org.springframework.web.cors.CorsConfigurationSource;
import org.springframework.web.cors.UrlBasedCorsConfigurationSource;

@Configuration
@EnableWebSecurity
public class SecurityConfig {

        // Origins allowed to call the API. Defaults cover local dev; add the
        // deployed origin (e.g. http://74.225.180.0:83) via the
        // APP_CORS_ALLOWED_ORIGINS env var — comma-separated, no trailing slash.
        @Value("${app.cors.allowed-origins:"
                        + "http://localhost:83,http://localhost:5173,http://localhost:5174,http://localhost:5175,"
                        + "http://127.0.0.1:83,http://127.0.0.1:5173,http://127.0.0.1:5174,http://127.0.0.1:5175,"
                        + "http://74.225.180.0:83}")
        private List<String> allowedOrigins;

        @Bean
        public SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
                http
                                .cors(cors -> cors.configurationSource(corsConfigurationSource()))
                                .csrf(csrf -> csrf.ignoringRequestMatchers(
                                                "/api/public/**",
                                                "/api/userRegister/**",
                                                "/api/userLogin/**",
                                                "/api/roles/**",
                                                "/api/v1/donors",
                                                "/api/v1/donors/**",
                                                "/api/v1/funding",
                                                "/api/v1/funding/**",
                                                "/api/v1/dashboard/**",
                                                "/api/v1/reports/**",
                                                "/api/v1/programmes",
                                                "/api/v1/programmes/**",
                                                "/api/v1/geography",
                                                "/api/v1/geography/**",
                                                "/api/v1/notifications",
                                                "/api/v1/notifications/**",
                                                "/api/v1/role-directory",
                                                "/api/v1/organisations",
                                                "/api/v1/organisations/**",
                                                "/api/v1/roles",
                                                "/api/v1/roles/**",
                                                "/api/v1/user-registrations",
                                                "/api/v1/user-registrations/**",
                                                "/api/v1/vendors",
                                                "/api/v1/vendors/**",
                                                "/api/v1/payment-modes",
                                                "/api/v1/payment-modes/**",
                                                "/api/v1/departments",
                                                "/api/v1/departments/**",
                                                "/api/v1/designations",
                                                "/api/v1/designations/**",
                                                "/api/v1/donor-types",
                                                "/api/v1/donor-types/**",
                                                "/api/v1/over-budget-reasons",
                                                "/api/v1/over-budget-reasons/**",
                                                "/api/v1/release-criterion-types",
                                                "/api/v1/release-criterion-types/**",
                                                "/api/v1/document-types",
                                                "/api/v1/document-types/**",
                                                "/api/v1/budget-categories",
                                                "/api/v1/budget-categories/**",
                                                "/api/v1/budgets",
                                                "/api/v1/budgets/**",
                                                "/api/v1/outflow-budget",
                                                "/api/v1/outflow-budget/**",
                                                "/api/v1/debit-notes",
                                                "/api/v1/debit-notes/**",
                                                "/api/v1/credit-notes",
                                                "/api/v1/credit-notes/**",
                                                "/api/v1/payment-type-groups",
                                                "/api/v1/payment-type-groups/**",
                                                "/api/v1/payment-type-ledgers",
                                                "/api/v1/payment-type-ledgers/**",
                                                "/api/v1/financial-years",
                                                "/api/v1/financial-years/**",
                                                "/api/v1/bank-details",
                                                "/api/v1/bank-details/**",
                                                "/api/v1/employees",
                                                "/api/v1/employees/**",
                                                "/api/v1/employee-allocations",
                                                "/api/v1/employee-allocations/**",
                                                "/api/v1/inflow-budget",
                                                "/api/v1/inflow-budget/**",
                                                "/api/v1/tally-mappings",
                                                "/api/v1/tally-mappings/**"))
                                .authorizeHttpRequests(auth -> auth
                                                .requestMatchers(HttpMethod.OPTIONS, "/**").permitAll()
                                                .requestMatchers(
                                                                "/",
                                                                "/api/public/**",
                                                                "/api/userRegister",
                                                                "/api/userRegister/**",
                                                                "/api/userLogin",
                                                                "/api/userLogin/**",
                                                                "/api/roles",
                                                                "/api/roles/**",
                                                                "/api/v1/donors",
                                                                "/api/v1/donors/**",
                                                                "/api/v1/funding",
                                                                "/api/v1/funding/**",
                                                                "/api/v1/dashboard/**",
                                                                "/api/v1/reports/**",
                                                                "/api/v1/programmes",
                                                                "/api/v1/programmes/**",
                                                                "/api/v1/geography",
                                                                "/api/v1/geography/**",
                                                                // Read-only rate lookups for the grant form's FX field;
                                                                // GET-only, so no CSRF exemption is needed.
                                                                "/api/v1/fx-rates",
                                                                "/api/v1/notifications",
                                                                "/api/v1/notifications/**",
                                                                "/api/v1/role-directory",
                                                                "/api/v1/organisations",
                                                                "/api/v1/organisations/**",
                                                                "/api/v1/roles",
                                                                "/api/v1/roles/**",
                                                                "/api/v1/user-registrations",
                                                                "/api/v1/user-registrations/**",
                                                                "/api/v1/vendors",
                                                                "/api/v1/vendors/**",
                                                                "/api/v1/payment-modes",
                                                                "/api/v1/payment-modes/**",
                                                                "/api/v1/departments",
                                                                "/api/v1/departments/**",
                                                                "/api/v1/designations",
                                                                "/api/v1/designations/**",
                                                                "/api/v1/donor-types",
                                                                "/api/v1/donor-types/**",
                                                                "/api/v1/over-budget-reasons",
                                                                "/api/v1/over-budget-reasons/**",
                                                                "/api/v1/release-criterion-types",
                                                                "/api/v1/release-criterion-types/**",
                                                                "/api/v1/document-types",
                                                                "/api/v1/document-types/**",
                                                                "/api/v1/budget-categories",
                                                                "/api/v1/budget-categories/**",
                                                                "/api/v1/budgets",
                                                                "/api/v1/budgets/**",
                                                                "/api/v1/outflow-budget",
                                                                "/api/v1/outflow-budget/**",
                                                                "/api/v1/debit-notes",
                                                                "/api/v1/debit-notes/**",
                                                                "/api/v1/credit-notes",
                                                                "/api/v1/credit-notes/**",
                                                                "/api/v1/payment-type-groups",
                                                                "/api/v1/payment-type-groups/**",
                                                                "/api/v1/payment-type-ledgers",
                                                                "/api/v1/payment-type-ledgers/**",
                                                                "/api/v1/financial-years",
                                                                "/api/v1/financial-years/**",
                                                                "/api/v1/bank-details",
                                                                "/api/v1/bank-details/**",
                                                                "/api/v1/employees",
                                                                "/api/v1/employees/**",
                                                                "/api/v1/employee-allocations",
                                                                "/api/v1/employee-allocations/**",
                                                                "/api/v1/inflow-budget",
                                                                "/api/v1/inflow-budget/**",
                                                                "/api/v1/tally-mappings",
                                                                "/api/v1/tally-mappings/**",
                                                                "/swagger-ui.html",
                                                                "/swagger-ui/**",
                                                                "/api-docs/**",
                                                                "/api-docs")
                                                .permitAll()
                                                .anyRequest().authenticated());
                return http.build();
        }

        @Bean
        public PasswordEncoder passwordEncoder() {
                return new BCryptPasswordEncoder();
        }

        @Bean
        public CorsConfigurationSource corsConfigurationSource() {
                CorsConfiguration configuration = new CorsConfiguration();
                // setAllowedOriginPatterns (not setAllowedOrigins) so we may add
                // patterns later and stay compatible with allowCredentials=true.
                configuration.setAllowedOriginPatterns(allowedOrigins);
                configuration.setAllowedMethods(List.of("GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"));
                configuration.setAllowedHeaders(List.of("Authorization", "Cache-Control", "Content-Type"));
                configuration.setAllowCredentials(true);

                UrlBasedCorsConfigurationSource source = new UrlBasedCorsConfigurationSource();
                source.registerCorsConfiguration("/**", configuration);
                return source;
        }
}
