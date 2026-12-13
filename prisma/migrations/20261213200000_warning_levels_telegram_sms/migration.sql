-- Warning Level 1/2/3 + Telegram channel (reworked; never applied on main).
-- Backfill from legacy warningCm / criticalCm:
--   warning1Cm = 80% of warningCm
--   warning2Cm = warningCm
--   warning3Cm = midpoint(warningCm, criticalCm)

-- AlterTable devices: add leveled thresholds
ALTER TABLE `devices`
  ADD COLUMN `warning1Cm` DOUBLE NOT NULL DEFAULT 200,
  ADD COLUMN `warning2Cm` DOUBLE NOT NULL DEFAULT 250,
  ADD COLUMN `warning3Cm` DOUBLE NOT NULL DEFAULT 285;

UPDATE `devices`
SET
  `warning1Cm` = ROUND(`warningCm` * 0.8, 1),
  `warning2Cm` = `warningCm`,
  `warning3Cm` = ROUND((`warningCm` + `criticalCm`) / 2, 1);

ALTER TABLE `devices` DROP COLUMN `warningCm`;

-- AlterTable alerts: expand enum, remap legacy WARNING → WARNING_2, then finalize
ALTER TABLE `alerts`
  MODIFY `thresholdType` ENUM('WARNING', 'WARNING_1', 'WARNING_2', 'WARNING_3', 'CRITICAL', 'ALL_CLEAR') NOT NULL;

UPDATE `alerts` SET `thresholdType` = 'WARNING_2' WHERE `thresholdType` = 'WARNING';

ALTER TABLE `alerts`
  MODIFY `thresholdType` ENUM('WARNING_1', 'WARNING_2', 'WARNING_3', 'CRITICAL', 'ALL_CLEAR') NOT NULL,
  MODIFY `channel` ENUM('SMS', 'WHATSAPP', 'TELEGRAM') NOT NULL DEFAULT 'WHATSAPP';

-- AlterTable recipients: SMS on by default for Semaphore
ALTER TABLE `recipients` MODIFY `smsEnabled` BOOLEAN NOT NULL DEFAULT true;
