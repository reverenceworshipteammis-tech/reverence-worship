"use server";

import { saveAnnualCommitment } from "@/lib/member-contributions";
import { requirePermission } from "@/lib/auth";

function readString(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value.trim() : "";
}

export async function commitAnnualContribution(formData: FormData) {
  const user = await requirePermission("contributions", "create");
  const year = Number(readString(formData, "year"));
  return saveAnnualCommitment(user.id, year, readString(formData, "annual_amount"));
}
