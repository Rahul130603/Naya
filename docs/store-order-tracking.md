# Store order tracking

Administrators use Store Orders Ledger or Fulfillment Center in the main admin dashboard. The portal admin dashboard also has order management under Patient activity.

Orders progress through Order received, Order confirmed, Packing, Shipped, Out for delivery, and Delivered. Courier name and tracking number are required before shipping. Cancellation is available before delivery. Cancelled or delivered orders can move to Refund pending, then Refunded. Cancellation and refund reasons are required. Refunded requires the completed payment transaction reference. Refunds are processed separately, then recorded here.

Customer order lists load from the API using the authenticated account ID. They refresh every 10 seconds and when the browser regains focus. No courier API or automatic payment refund is performed. Older guest orders without a saved account ID remain visible to administrators and are not automatically assigned to an account.

## Production database permission

The production role previously received SELECT and INSERT only on PatientActivity. Status updates also require UPDATE on status and detail. Run the following in the EC2 terminal against the confirmed local database using its owner account before testing admin updates.

```bash
sudo -u postgres psql -X -d naya -v ON_ERROR_STOP=1 -c 'GRANT UPDATE ("status", "detail") ON TABLE public."PatientActivity" TO naya_app;'
```

This changes permissions only. It does not change order data. No schema migration is needed. Deploy the frontend and backend together.

## Manual verification

1. Log in as a customer and place one test order. Save its reference.
2. Open a different browser session as admin. Find that reference in Store Orders Ledger.
3. Set Order confirmed, then Packing. The customer tracking should reflect each update within 10 seconds.
4. Attempt Shipped without courier details. It must fail validation. Enter the courier name and tracking number and save Shipped.
5. Set Out for delivery, then Delivered. Check the customer's timeline and history.
6. For a separate test order, cancel with a reason. Record Refund pending only if a refund is due. After processing the refund separately, enter the actual transaction reference and mark Refunded.
7. Sign in as a different customer. The first customer's orders must not appear. Sign out and confirm order data is cleared.
8. If another administrator changes an order while it is open, an outdated save must fail with a refresh prompt.

Automated regression tests cover account scoping, role checks, status history, shipping validation, cancellation/refund validation, and concurrent update conflicts. Live AWS permissions and courier/refund operations need production verification.
