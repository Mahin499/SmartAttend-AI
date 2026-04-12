const { createClient } = require('@supabase/supabase-js');

const supabase = createClient(
  'https://239piywv.ap-southeast.insforge.app',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3OC0xMjM0LTU2NzgtOTBhYi1jZGVmMTIzNDU2NzgiLCJlbWFpbCI6ImFub25AaW5zZm9yZ2UuY29tIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzI0NzQ0NzV9.ov5mZJsFA7nYhy5JF9NZO35SyJ0guH1utKQd-vIeJ7I'
);

async function signUpUser(email, password, name, role, instituteId = null, instituteName = null) {
  console.log(`Signing up ${email}...`);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        name,
        role,
        institute_name: instituteName,
        institute_id: instituteId
      }
    }
  });

  if (error) {
    console.error(`Error signing up ${email}:`, error.message);
    return null;
  }
  
  const user = data.user;
  console.log(`User created: ${user.id}`);
  
  if (role === 'principal') {
    // Principal registers institute (Phase 2, but doing it here if needed? Wait Phase 2 says "Login as Principal. Register institute")
    // Let's just create the auth user here as per Phase 1.
    // Wait, the UI for /register creates the institute at the SAME time.
    // Let's follow the UI logic or just create the auth user.
  }
  
  return user;
}

async function main() {
  const p = await signUpUser('principal@tempmail.com', 'TestPass123!', 'Dr. Principal', 'principal');
  const f1 = await signUpUser('faculty1@tempmail.com', 'TestPass123!', 'Prof. One', 'faculty');
  const f2 = await signUpUser('faculty2@tempmail.com', 'TestPass123!', 'Prof. Two', 'faculty');
  const f3 = await signUpUser('faculty3@tempmail.com', 'TestPass123!', 'Prof. Three', 'faculty');
  
  console.log('Done signing up users.');
}

main();
