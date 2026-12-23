-- Новогоднее оформление сайта: off | auto | on
ALTER TABLE "Settings" ADD COLUMN "newYearMode" TEXT NOT NULL DEFAULT 'auto';
