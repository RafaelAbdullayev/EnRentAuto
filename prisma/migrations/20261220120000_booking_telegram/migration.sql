-- Уведомления клиенту в Telegram и язык заказа
ALTER TABLE "Booking" ADD COLUMN "locale" TEXT NOT NULL DEFAULT 'ru';
ALTER TABLE "Booking" ADD COLUMN "telegramChatId" TEXT;
