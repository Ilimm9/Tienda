-- Conteo de cada tabla y suma de cada columna numérica de totales o centavos.
-- Se consulta al respaldar y al restaurar; ambos resultados deben ser idénticos.
SELECT linea FROM (
    SELECT format('filas %s %s', c.relname,
        (xpath('/row/n/text()', query_to_xml(
            format('SELECT count(*) AS n FROM %I.%I', n.nspname, c.relname), false, true, '')))[1]) AS linea
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
    UNION ALL
    SELECT format('suma %s.%s %s', c.relname, a.attname,
        (xpath('/row/n/text()', query_to_xml(
            format('SELECT coalesce(sum(%I), 0) AS n FROM %I.%I', a.attname, n.nspname, c.relname), false, true, '')))[1])
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
        AND (a.attname LIKE '%total%' OR a.attname LIKE '%\_centavos')
    JOIN pg_type t ON t.oid = a.atttypid AND t.typcategory = 'N'
    WHERE n.nspname = 'public' AND c.relkind = 'r'
) resumen
ORDER BY linea COLLATE "C";
