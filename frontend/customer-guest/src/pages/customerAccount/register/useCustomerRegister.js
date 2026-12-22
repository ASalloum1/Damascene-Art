// Customer registration for the #250 variant B: variant A's logic (RegisterPage.jsx),
// returning error codes so each variant words them in Arabic or English. useAccountForm.js
// checks the fields; the server's 422 errors come back per field.
import { useApi } from '../../../context/apiContext.js';
import { customerFetch } from '../../../api/customerAuth.js';
import { useAccountLanguage } from '../format.js';
import { API_CONFIG } from '../../../config/api.config.js';
import { useAccountForm } from './useAccountForm.js';

const REGISTER_FIELDS = ['first_name', 'last_name', 'email', 'phone', 'address', 'password', 'password_confirmation'];

/** `onRegistered` gets the address. The server answers the same for one that already has an account (#383). */
export function useCustomerRegister(onRegistered) {
  const { lang } = useAccountLanguage();
  const { baseUrl, buildRequestInit } = useApi();

  return useAccountForm(REGISTER_FIELDS, {
    name: 'useCustomerRegister',
    request: (values) => {
      const firstName = values.first_name.trim();
      const lastName = values.last_name.trim();
      return customerFetch(
        `${baseUrl}${API_CONFIG.ENDPOINTS.register}`,
        buildRequestInit({
          method: 'POST',
          headers: { Accept: 'application/json', 'Accept-Language': lang },
          body: JSON.stringify({
            name: `${firstName} ${lastName}`,
            first_name: firstName,
            last_name: lastName,
            phone: values.phone.trim(),
            email: values.email.trim(),
            password: values.password,
            password_confirmation: values.password_confirmation,
            address: values.address.trim(),
          }),
        }),
        { purpose: 'guest' },
      );
    },
    onSaved: (values) => onRegistered(values.email.trim()),
  });
}
