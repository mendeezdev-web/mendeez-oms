"use client";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Plus, ShieldCheck, UserCheck, UserX } from "lucide-react";
import { PageHeader } from "@/components/app/app-shell";
import { useSession } from "@/components/app/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api } from "@/lib/fetcher";
import { PERMISSIONS, ROLES, ROLE_DESCRIPTIONS, ROLE_LABELS, ROLE_PERMISSIONS, type Role } from "@/lib/auth/permissions";

interface U {
  id: string;
  username: string;
  name: string;
  role: Role;
  active: boolean;
  lastLoginAt?: string;
  createdAt: string;
}
const ROLE_ITEMS = ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] }));
const fmt = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never");

function RoleSelect({ value, onChange, disabled }: { value: Role; onChange: (r: Role) => void; disabled?: boolean }) {
  return (
    <Select value={value} onValueChange={(v) => v && onChange(v as Role)} items={ROLE_ITEMS} disabled={disabled}>
      <SelectTrigger size="sm" className="w-36">
        <SelectValue />
      </SelectTrigger>
      <SelectContent alignItemWithTrigger={false}>
        {ROLE_ITEMS.map((r) => (
          <SelectItem key={r.value} value={r.value}>
            {r.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PasswordReveal({ title, username, password, onClose }: { title: string; username: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Copy this password now and give it to {username}. It is not stored anywhere and can&apos;t be shown again.</DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2 rounded-md border bg-muted px-3 py-2 font-mono text-sm">
          <span className="flex-1 select-all break-all">{password}</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              void navigator.clipboard.writeText(password);
              setCopied(true);
            }}
          >
            {copied ? <Check className="size-4" /> : <Copy className="size-4" />} {copied ? "Copied" : "Copy"}
          </Button>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function UsersView() {
  const { user: me } = useSession();
  const [users, setUsers] = useState<U[] | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const [reveal, setReveal] = useState<{ title: string; username: string; password: string } | null>(null);

  const load = useCallback(() => {
    api<{ users: U[] }>("/api/users")
      .then((d) => setUsers(d.users))
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function patch(u: U, body: Record<string, unknown>, okMsg: string) {
    api<{ user: U; password?: string }>(`/api/users/${u.id}`, { method: "PATCH", json: body })
      .then((d) => {
        toast.success(okMsg);
        if (d.password) setReveal({ title: "New password", username: u.username, password: d.password });
        load();
      })
      .catch((e: Error) => toast.error(e.message));
  }

  return (
    <>
      <PageHeader
        title="Users"
        description="Who can sign in and what they can do."
        actions={
          <Button onClick={() => setAdding(true)}>
            <Plus className="size-4" /> Add user
          </Button>
        }
      />
      <div className="p-6">
        <Tabs defaultValue="users">
          <TabsList>
            <TabsTrigger value="users">Users</TabsTrigger>
            <TabsTrigger value="roles">Roles &amp; permissions</TabsTrigger>
          </TabsList>

          <TabsContent value="users" className="mt-4">
            {error && <p className="mb-3 text-sm text-destructive">{error}</p>}
            <div className="rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>User</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Last sign-in</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users === null && (
                    <TableRow>
                      <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                        Loading…
                      </TableCell>
                    </TableRow>
                  )}
                  {users?.map((u) => {
                    const self = u.id === me?.id;
                    return (
                      <TableRow key={u.id}>
                        <TableCell>
                          <div className="font-medium">
                            {u.name} {self && <Badge variant="secondary">You</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">@{u.username}</div>
                        </TableCell>
                        <TableCell>
                          <RoleSelect value={u.role} disabled={self} onChange={(role) => patch(u, { role }, `${u.username} is now ${ROLE_LABELS[role]}`)} />
                        </TableCell>
                        <TableCell>
                          {u.active ? (
                            <Badge className="gap-1 bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
                              <UserCheck className="size-3" /> Active
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="gap-1">
                              <UserX className="size-3" /> Disabled
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">{fmt(u.lastLoginAt)}</TableCell>
                        <TableCell className="space-x-2 text-right">
                          <Button size="sm" variant="outline" onClick={() => patch(u, { resetPassword: true }, "Password reset")}>
                            <KeyRound className="size-4" /> Reset password
                          </Button>
                          <Button size="sm" variant="outline" disabled={self} onClick={() => patch(u, { active: !u.active }, u.active ? "User disabled" : "User enabled")}>
                            {u.active ? "Disable" : "Enable"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">After five wrong passwords, that network is blocked for the account for 15 minutes; the real user can still sign in from elsewhere. Signing out or changing a password ends sessions in every browser. Disabling a user signs them out within a few seconds.</p>
          </TabsContent>

          <TabsContent value="roles" className="mt-4 space-y-4">
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {ROLES.map((r) => (
                <div key={r} className="rounded-lg border p-4">
                  <div className="flex items-center gap-2 font-medium">
                    <ShieldCheck className="size-4" /> {ROLE_LABELS[r]}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{ROLE_DESCRIPTIONS[r]}</p>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-lg border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Permission</TableHead>
                    {ROLES.map((r) => (
                      <TableHead key={r} className="text-center">
                        {ROLE_LABELS[r]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {PERMISSIONS.map((p) => (
                    <TableRow key={p}>
                      <TableCell className="font-mono text-xs">{p}</TableCell>
                      {ROLES.map((r) => (
                        <TableCell key={r} className="text-center">
                          {ROLE_PERMISSIONS[r].includes(p) ? <Check className="mx-auto size-4 text-emerald-600" aria-label="Allowed" /> : <span className="text-muted-foreground" aria-label="Not allowed">–</span>}
                        </TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {adding && (
        <AddUser
          onClose={() => setAdding(false)}
          onCreated={(username, password) => {
            setAdding(false);
            load();
            if (password) setReveal({ title: "User created", username, password });
            else toast.success(`User ${username} created`);
          }}
        />
      )}
      {reveal && <PasswordReveal {...reveal} onClose={() => setReveal(null)} />}
    </>
  );
}

function AddUser({ onClose, onCreated }: { onClose: () => void; onCreated: (username: string, password?: string) => void }) {
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    api<{ user: U; password?: string }>("/api/users", { method: "POST", json: { username, name, role, password: password || undefined } })
      .then((d) => onCreated(d.user.username, d.password))
      .catch((err: Error) => {
        setError(err.message);
        setBusy(false);
      });
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add user</DialogTitle>
            <DialogDescription>Leave the password empty to generate a strong one.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="nu-name">Full name</Label>
            <Input id="nu-name" value={name} onChange={(e) => setName(e.target.value)} required />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-user">Username</Label>
            <Input id="nu-user" value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="off" required />
          </div>
          <div className="space-y-1.5">
            <Label>Role</Label>
            <RoleSelect value={role} onChange={setRole} />
            <p className="text-xs text-muted-foreground">{ROLE_DESCRIPTIONS[role]}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-pass">Password (optional)</Label>
            <Input id="nu-pass" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button type="submit" disabled={busy}>{busy ? "Creating…" : "Create user"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
