-- 《猫猫甜品屋》开放域排行榜表（装潢总星榜 + 每日品鉴速通榜）
CREATE TABLE IF NOT EXISTS `cat_dessert_rank` (
  `id` BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  `board` TINYINT UNSIGNED NOT NULL COMMENT '1=装潢总星榜, 2=今日品鉴速通榜',
  `date_key` VARCHAR(8) NOT NULL COMMENT 'board=1 固定 ALL；board=2 为北京时间 YYYYMMDD',
  `player_id` VARCHAR(128) NOT NULL COMMENT 'x-tt-openid 或兜底 clientId',
  `shop_name` VARCHAR(32) NOT NULL DEFAULT '我的猫猫甜品屋',
  `shop_title` VARCHAR(32) NOT NULL DEFAULT '见习烘焙师',
  `score` INT UNSIGNED NOT NULL DEFAULT 0,
  `cats` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `dex` TINYINT UNSIGNED NOT NULL DEFAULT 1,
  `updated_at` BIGINT NOT NULL DEFAULT 0,
  `created_at` TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uk_board_date_player` (`board`, `date_key`, `player_id`),
  KEY `idx_board_date_score` (`board`, `date_key`, `score` DESC, `updated_at` ASC)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
