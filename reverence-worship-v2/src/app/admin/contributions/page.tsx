import { getContributionOverview } from "@/lib/member-contributions";
import { MyContributionsClient } from "@/components/my-contributions-client";
import { getUserPermissionSet, permissionSetHas, requirePageAccess } from "@/lib/auth";
import { hasSuperAdminRole } from "@/lib/system-account-rules";
import { redirect } from "next/navigation";

type ContributionsPageProps = {
  searchParams: Promise<{ year?: string }>;
};

export default async function MyContributionsPage({ searchParams }: ContributionsPageProps) {
  const user = await requirePageAccess("contributions");
  if (hasSuperAdminRole(user.roles.map(({ role }) => role.name))) redirect("/admin/dashboard");
  const permissions = await getUserPermissionSet(user);
  const params = await searchParams;
  const overview = await getContributionOverview(user.id, params.year, permissionSetHas(permissions, "contributions", "create"));
  return <MyContributionsClient {...overview} />;
}
