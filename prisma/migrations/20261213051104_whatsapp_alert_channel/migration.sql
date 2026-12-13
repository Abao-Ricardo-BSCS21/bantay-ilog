-- AlterTable
ALTER TABLE `alerts` ADD COLUMN `channel` ENUM('SMS', 'WHATSAPP') NOT NULL DEFAULT 'WHATSAPP',
    ADD COLUMN `errorMessage` VARCHAR(500) NULL,
    ADD COLUMN `providerMessageId` VARCHAR(191) NULL,
    ADD COLUMN `requestPayload` TEXT NULL,
    MODIFY `thresholdType` ENUM('WARNING', 'CRITICAL', 'ALL_CLEAR') NOT NULL,
    MODIFY `status` ENUM('RECORDED', 'SENT', 'FAILED', 'SKIPPED') NOT NULL DEFAULT 'RECORDED';

-- AlterTable
ALTER TABLE `recipients` ADD COLUMN `smsEnabled` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `whatsappEnabled` BOOLEAN NOT NULL DEFAULT true;

-- CreateIndex
CREATE INDEX `alerts_channel_createdAt_idx` ON `alerts`(`channel`, `createdAt`);
