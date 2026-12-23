import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queries } from './api/queries';
import { logIn, logOut } from './api/session';
import { ErrorAlert } from './components/error-alert';
import { Button } from './components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { CustomerView } from './features/customer-view';
import { StaffView } from './features/staff-view';

export function App() {
  const queryClient = useQueryClient();
  const me = useQuery(queries.me());
  const logout = useMutation({
    mutationFn: logOut,
    onSuccess: async () => {
      // Drop the previous user's Orders before the next one logs in.
      queryClient.removeQueries({ queryKey: queries.allOrders() });
      await queryClient.invalidateQueries({ queryKey: queries.me().queryKey });
    },
  });

  if (me.isPending) return null;

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6 p-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Orders</h1>
        {me.data && (
          <div className="flex items-center gap-3 text-sm">
            <span>
              {me.data.role === 'staff' ? 'Staff' : 'Customer'} {me.data.id}
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => logout.mutate()}
              disabled={logout.isPending}
            >
              Вийти
            </Button>
          </div>
        )}
      </header>
      <ErrorAlert error={me.error ?? logout.error} />
      {me.data === null && <Login />}
      {me.data?.role === 'customer' && <CustomerView />}
      {me.data?.role === 'staff' && <StaffView />}
    </div>
  );
}

const DEMO_USERS = [
  { id: 'c-1', label: 'Customer c-1' },
  { id: 'c-2', label: 'Customer c-2' },
  { id: 's-1', label: 'Staff s-1' },
];

function Login() {
  const queryClient = useQueryClient();
  const login = useMutation({
    mutationFn: logIn,
    onSuccess: (user) => queryClient.setQueryData(queries.me().queryKey, user),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Увійти через моноліт</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex gap-2">
          {DEMO_USERS.map(({ id, label }) => (
            <Button
              key={id}
              variant="outline"
              onClick={() => login.mutate(id)}
              disabled={login.isPending}
            >
              {label}
            </Button>
          ))}
        </div>
        <ErrorAlert error={login.error} />
      </CardContent>
    </Card>
  );
}
