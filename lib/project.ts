// The publishable key identifies the project to Supabase Auth. No privileged API keys here.
const customUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
export const projectUrl = customUrl || "https://qeryhcernrwjhsglwync.supabase.co";
export const publicKey =
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  (!customUrl ? "sb_publishable_w6F-NMdM7hqiDWhG2LehhA_Syw8sTBN" : "");
