import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "./index";

export async function getServerSession() {
  const auth = getAuth();
  return auth.api.getSession({
    headers: await headers(),
  });
}

export async function requireServerSession() {
  const session = await getServerSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}
