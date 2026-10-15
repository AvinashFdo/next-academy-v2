// How an account can sign in. Password tools depend on whether a password hash
// exists, NOT on `authProvider` (which only records how the account was created):
// a password account that also linked Google keeps its password tools.

type Credentials = { password?: string | null; googleId?: string | null; authProvider?: string | null };

/** No password to reset or change, and the person signs in with Google. */
export const isGoogleOnly = (u: Credentials): boolean => !u.password && (!!u.googleId || u.authProvider === 'GOOGLE');

/** Replaces the hash and the Google id with two safe booleans. */
export const withAuthFlags = <T extends { password?: string | null; googleId?: string | null }>(user: T) => {
  const { password, googleId, ...rest } = user;
  return { ...rest, hasPassword: !!password, googleLinked: !!googleId };
};
