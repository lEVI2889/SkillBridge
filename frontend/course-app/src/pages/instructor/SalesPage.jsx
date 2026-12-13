import { useEffect, useState } from "react";
import { api } from "../../api";

export default function SalesPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [page, setPage] = useState(1);
  useEffect(() => {
    api(`/payments/sales/mine?page=${page}&limit=10`).then(setData).catch((reason) => setError(reason.message));
  }, [page]);
  return <div className="space-y-5"><div><p className="text-sm font-bold uppercase tracking-wider text-indigo-600">Instructor</p><h1 className="mt-1 text-3xl font-black">Payments / Sales</h1></div>{error && <p className="text-sm text-rose-700">{error}</p>}<div className="grid gap-3 sm:grid-cols-4">{[["Total sales", data?.summary?.totalSales], ["This month", data?.summary?.thisMonth], ["Orders", data?.summary?.numberOfOrders], ["Coupon orders", data?.summary?.couponDiscountedOrders]].map(([label, value]) => <div key={label} className="panel"><p className="text-xs font-bold text-slate-500">{label}</p><p className="mt-2 text-xl font-black">{label.includes("sales") || label === "This month" ? `BDT ${Number(value || 0).toFixed(2)}` : value || 0}</p></div>)}</div><div className="overflow-x-auto panel"><table className="w-full text-left text-sm"><thead><tr><th>Buyer</th><th>Item</th><th>Amount</th><th>Coupon</th><th>Date</th><th>Status</th></tr></thead><tbody>{data?.sales?.map((sale) => <tr key={sale._id} className="border-t"><td className="py-3">{sale.user?.name || sale.user?.email}</td><td>{sale.itemName}</td><td>BDT {Number(sale.amount).toFixed(2)}</td><td>{sale.couponCode || "-"}</td><td>{new Date(sale.paidAt || sale.createdAt).toLocaleDateString()}</td><td>{sale.status}</td></tr>)}</tbody></table></div>{data?.pagination?.pages > 1 && <div className="flex justify-center gap-2"><button className="btn-secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button><button className="btn-secondary" disabled={page >= data.pagination.pages} onClick={() => setPage(page + 1)}>Next</button></div>}</div>;
}
