import RequireRole from "@/components/auth/RequireRole";

export default function Layout({ children }: { children: React.ReactNode }) {
  return <RequireRole roles={["SHIPPER", "TRANSPORTER", "ADMIN"]}>{children}</RequireRole>;
}
