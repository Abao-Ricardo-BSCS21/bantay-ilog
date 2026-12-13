-- AlterTable
ALTER TABLE `devices` ADD COLUMN `nearWarningCm` DOUBLE NULL;

-- AlterTable
ALTER TABLE `alerts` MODIFY `thresholdType` ENUM('NEAR_WARNING', 'WARNING', 'CRITICAL', 'ALL_CLEAR') NOT NULL,
    MODIFY `channel` ENUM('SMS', 'WHATSAPP', 'TELEGRAM') NOT NULL DEFAULT 'WHATSAPP';

-- AlterTable
ALTER TABLE `recipients` MODIFY `smsEnabled` BOOLEAN NOT NULL DEFAULT true;
