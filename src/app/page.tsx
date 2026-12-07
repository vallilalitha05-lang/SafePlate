import { BriefcaseBusiness } from "lucide-react";
import { LoginForm } from "@/components/auth/login-form";
import { DemoLogin } from "@/components/auth/demo-login";
import { availableDemoRoles } from "@/lib/demo";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function Home() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/40 px-4">
      <Card className="w-full max-w-md shadow-lg shadow-primary/5">
        <CardHeader>
          <div className="mb-4 flex items-center gap-2 text-primary"><BriefcaseBusiness className="h-6 w-6" /><span className="font-semibold">SafePlate</span></div>
          <CardTitle className="text-2xl">Welcome back</CardTitle>
          <CardDescription>Sign in to continue to your workspace.</CardDescription>
        </CardHeader>
        <CardContent><LoginForm /><DemoLogin roles={availableDemoRoles()} /></CardContent>
      </Card>
    </main>
  );
}
