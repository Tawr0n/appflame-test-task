CREATE TABLE "products" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"price" bigint NOT NULL,
	"currency" char(3) NOT NULL,
	CONSTRAINT "products_currency_check" CHECK ("products"."currency" = 'UAH')
);
