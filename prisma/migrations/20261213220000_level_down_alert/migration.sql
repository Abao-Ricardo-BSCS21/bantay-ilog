-- AlterTable: record downward level-change alerts in history
ALTER TABLE `alerts`
  MODIFY `thresholdType` ENUM(
    'WARNING_1',
    'WARNING_2',
    'WARNING_3',
    'CRITICAL',
    'ALL_CLEAR',
    'LEVEL_DOWN'
  ) NOT NULL;
