// Where to find these in Supabase:
//   SUPABASE_URL      Settings → Data API → Project URL
//   SUPABASE_ANON_KEY Settings → API Keys → Publishable key (sb_publishable_…)
//
// Never put a key from the "Secret keys" section here.
//
// These are the diary's values, and that is deliberate: the library lives in the
// same Supabase project so that a later phase can connect a saved article to
// what I was writing that week. Signing in here means signing in with the diary's
// account.
//
// Yes, they are committed to the repo, and that is fine: the publishable key is
// designed to be public in browser apps. It grants nothing on its own — every
// table is protected by row level security, so a row is only readable by the
// signed-in account that owns it. The password is what protects the library.

const SUPABASE_URL = "https://adytbgjgsncylyxzonmk.supabase.co";
const SUPABASE_ANON_KEY = "sb_publishable_YxNR7MOktLtu4RKu4roxPQ_hsyLXGnq";

// Originals larger than this are not uploaded. The free Supabase tier gives 1 GB
// of file storage and Downloads alone is 294 MB, so the rule is: the thinking
// (records, why, highlights, text) always goes to Supabase; the bytes only go if
// they are small enough to be worth having on the phone. Bigger files wait for
// the local importer in phase 2.
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
