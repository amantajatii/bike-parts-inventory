CREATE TABLE IF NOT EXISTS items (
    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
    name VARCHAR(100) NOT NULL,
    category VARCHAR(80) NOT NULL,
    specification VARCHAR(120) NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    minimum_stock INT UNSIGNED NOT NULL,
    rack_location VARCHAR(60) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY uq_item_variant (name, specification)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;
