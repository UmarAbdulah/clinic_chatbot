/** Stand-in for Supabase Auth in tests: the only thing faked is "who is logged in". */
let current: { id: string; email: string } | null = null;

export const loginAs = (u: { id: string; email: string } | null) => {
  current = u;
};

export async function createClient() {
  return { auth: { getUser: async () => ({ data: { user: current }, error: null }) } };
}
