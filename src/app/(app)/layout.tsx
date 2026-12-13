import { AppShell } from "@/components/AppShell";
import { getSessionFromCookies } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionFromCookies();
  if (!session) redirect("/login");

  return <AppShell username={session.sub}>{children}</AppShell>;
}
