import { Suspense } from "react";
import { OrdersView } from "@/components/orders/orders-view";

export const metadata = { title: "Orders · Mendeez OMS" };

export default function OrdersPage() {
  return (
    <Suspense fallback={null}>
      <OrdersView />
    </Suspense>
  );
}
