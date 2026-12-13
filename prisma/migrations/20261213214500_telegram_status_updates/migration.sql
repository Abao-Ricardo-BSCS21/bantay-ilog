-- Periodic Telegram status updates + offline notice tracking (per device)

ALTER TABLE `devices`
  ADD COLUMN `statusUpdatesEnabled` BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN `statusUpdateIntervalMinutes` INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN `statusUpdateMinLevel` ENUM('NORMAL', 'WARNING_1', 'WARNING_2', 'WARNING_3', 'CRITICAL') NOT NULL DEFAULT 'NORMAL',
  ADD COLUMN `lastStatusUpdateAt` DATETIME(3) NULL,
  ADD COLUMN `offlineNotified` BOOLEAN NOT NULL DEFAULT false;
