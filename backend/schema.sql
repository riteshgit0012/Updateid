-- Existing database me ye tables chalao (agar pehle se nahi hain).
-- Agar aapke paas EOL / Lab / BMS ke tables already hain, to main.py me RESOURCES section edit karo.

CREATE TABLE IF NOT EXISTS users (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  name            VARCHAR(100) NOT NULL,
  username        VARCHAR(50)  NOT NULL UNIQUE,
  email           VARCHAR(150) NOT NULL UNIQUE,
  password_hash   VARCHAR(255) NOT NULL,
  is_verified     TINYINT(1)   NOT NULL DEFAULT 0,
  verify_token    VARCHAR(100) NULL,
  verify_expires  DATETIME     NULL,
  reset_token     VARCHAR(100) NULL,
  reset_expires   DATETIME     NULL,
  avatar          MEDIUMTEXT   NULL,
  created_at      TIMESTAMP    DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS eol_records (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  eol_id      VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255),
  status      VARCHAR(30),
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS lab_records (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  lab_id      VARCHAR(50) NOT NULL UNIQUE,
  description VARCHAR(255),
  status      VARCHAR(30),
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS bms_parameters (
  id        INT AUTO_INCREMENT PRIMARY KEY,
  bms_id    VARCHAR(50) NOT NULL,
  parameter VARCHAR(100) NOT NULL,
  value     VARCHAR(100),
  unit      VARCHAR(20),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
