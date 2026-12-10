-- Run in Supabase SQL Editor if you want dedicated columns on pos_products
ALTER TABLE public.pos_products
ADD COLUMN IF NOT EXISTS variants jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS bundle jsonb DEFAULT 'null'::jsonb;
