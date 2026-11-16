// SPDX-License-Identifier: HAU
import { ProfileSettings } from "@/components/account/ProfileSettings";

/**
 * "Admin / Profile & Settings": profile + change password lang muna.
 * Walang system settings dito kasi wala pang ganung endpoint sa API.
 */
export default function Page() {
  return <ProfileSettings />;
}
