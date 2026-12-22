SELECT 'orders', count(*), coalesce(sum(total),0) FROM sales.orders
UNION ALL SELECT 'refunds', count(*), coalesce(sum(amount),0) FROM sales.refunds
UNION ALL SELECT 'journals', count(*), coalesce(sum(amount),0) FROM accounting.event_journals
UNION ALL SELECT 'stock', count(*), NULL FROM inventory.stock_movements
UNION ALL SELECT 'audit', count(*), NULL FROM audit.activity;
