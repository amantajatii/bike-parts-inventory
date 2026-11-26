INSERT IGNORE INTO items
    (name, category, specification, quantity, minimum_stock, rack_location)
VALUES
    ('Ban dalam', 'Ban dan roda', '700×28–32C', 3, 2, 'Rak B'),
    ('Ban dalam', 'Ban dan roda', '26×1.75–2.125', 8, 2, 'Rak B'),
    ('Kampas rem', 'Pengereman', 'V-brake 70 mm', 1, 2, 'Rak A'),
    ('Rantai', 'Penggerak', '9 speed', 5, 1, 'Rak C'),
    ('Kabel rem', 'Pengereman', 'Universal 1.6 mm', 0, 3, 'Rak A');
