import { redirect } from "next/navigation";

// Everyone lands on the staff login. After login, send users to their role's home:
// dispatcher -> /dispatcher, admin -> /admin, driver -> /driver
export default function Home() {
  redirect("/login");
}
