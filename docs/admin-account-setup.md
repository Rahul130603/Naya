# Administrator account setup

Admin sign-in pages already include Forgot password links. Recovery emails for administrators now return to the admin sign-in flow after resetting the password. Email delivery requires the existing SMTP configuration.

## One-time production account change

The requested email is nayacuraadmin@gmail.com. No password is stored in source control. After deploying this change, run the following in the EC2 terminal from the deployed backend directory. The prompt hides the password. Type the requested password and press Enter.

```bash
cd /opt/nayacura/current/backend
read -r -s -p 'New admin password: ' nayacura_admin_password
printf '\n'
printf '%s' "$nayacura_admin_password" | node dist/scripts/configureAdmin.js --email nayacuraadmin@gmail.com
unset nayacura_admin_password
```

The script loads the application environment and writes to that configured database. It updates the existing admin if only one is present, or the admin already using the target email. If there are multiple different admin accounts, pass `--current-email existing-admin@example.com` to select one. If no admin exists, it creates an administrator and profile. It refuses to promote a patient or doctor account using that email.

The operation preserves existing MFA enrollment, revokes old sessions and outstanding password reset/MFA login challenges, and updates email/password in one transaction. Login still requires the existing administrator MFA flow. The script never runs automatically during deployment and does not reset credentials on every push.

After the command succeeds, use /admin-login. Test Forgot password with the new email and confirm that the delivered link includes portal=admin, expires after 30 minutes, and works only once. Production execution and SMTP delivery must be verified on EC2.
