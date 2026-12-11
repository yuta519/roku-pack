// Lets the demo show "Sign in again": after Expire sign-in, the next sign-in request fails once.
let refuseNext = false;

export function refuseNextDemoSignIn() {
  refuseNext = true;
}

// True once after refuseNextDemoSignIn().
export function takeDemoSignInRefusal(): boolean {
  const refused = refuseNext;
  refuseNext = false;
  return refused;
}
