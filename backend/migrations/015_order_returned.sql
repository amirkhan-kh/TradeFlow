-- A shipped order can come back to the warehouse. `returned` is terminal:
-- stock is put back with an `in` movement, client debt for that order is reversed once.
-- Payments already taken stay; they are not a second cash movement.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check
  CHECK (status IN ('new', 'confirmed', 'shipped', 'delivered', 'cancelled', 'returned'));
