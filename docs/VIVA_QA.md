# Viva / interview prep

**How do you prevent overselling?**
Three layers: UI caps quantity; the service runs `UPDATE ... SET stock = stock - ? WHERE id = ? AND stock >= ?` and treats 0 rows changed as "insufficient"; and `CHECK(stock >= 0)` rejects anything that slips through. The atomic conditional UPDATE means there is no read-then-write gap, so the same SQL is also correct on Postgres with many app instances.

**Two cashiers, last unit?**
Both run the conditional UPDATE. The database serializes row updates, so exactly one sees `changes = 1`; the other gets 0 and a 409.

**Why integer paise?**
Binary floats cannot represent 0.1 exactly, and errors accumulate across thousands of sums. Integers are exact. Conversion to rupees happens only when rendering.

**What is the idempotency key for?**
A double-click or a retry after a timeout would otherwise create two sales and deduct stock twice. The client generates one key per cart; the server stores it with a UNIQUE constraint and returns the original sale on repeat.

**Why keyset pagination instead of OFFSET?**
`WHERE id < ? ORDER BY id DESC LIMIT n` uses the primary key index, costs the same on page 1 and page 1000, and does not skip or duplicate rows when new sales arrive between page loads.

**Why store unit_price on sale_items?**
Prices change; invoices and profit must not.

**Why both products.stock and stock_movements?**
The ledger gives audit and reconciliation; the column gives O(1) reads. Invariant `stock = SUM(delta)` is tested.

**How is auth done, and what are its weaknesses?**
bcrypt-hashed passwords, JWT signed with a secret the server refuses to boot without in production, role checks as middleware on each route. Weaknesses I know about: token in localStorage (XSS), invoice link uses a query-string token, no login rate limiting, no refresh or revocation. Fixes: httpOnly cookies, short-lived signed download URLs, `express-rate-limit`, refresh tokens.

**Why do login errors look the same for wrong user and wrong password?**
To avoid user enumeration. The service also runs a bcrypt compare on a dummy hash when the user does not exist, so timing does not reveal it either.

**Why routes / services / db?**
Routes translate HTTP to function calls and validate input; services own business rules and transactions and are testable without HTTP; the DB layer can be swapped. Moving to Postgres touches `db/` and the service SQL placeholders, not routes or the UI.

**What would you do next?**
Postgres with migrations, httpOnly cookie sessions, rate limiting, returns/refunds, purchase orders, multi-shop with `shop_id` on every table.
