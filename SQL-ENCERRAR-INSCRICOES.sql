BEGIN;
CREATE TABLE IF NOT EXISTS public.seacom_registration_settings (
  id integer PRIMARY KEY CHECK (id = 1),
  closes_at timestamptz,
  message text NOT NULL DEFAULT '' CHECK (char_length(message) <= 3000),
  activity_deadlines jsonb NOT NULL DEFAULT '{}'
);
INSERT INTO public.seacom_registration_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
ALTER TABLE public.seacom_registration_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.seacom_registration_settings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.seacom_registration_settings TO anon, authenticated;
DROP POLICY IF EXISTS seacom_registration_settings_read ON public.seacom_registration_settings;
CREATE POLICY seacom_registration_settings_read ON public.seacom_registration_settings
  FOR SELECT TO anon, authenticated USING (true);

CREATE OR REPLACE FUNCTION public.seacom_save_registration_deadline(
  p_activity uuid, p_local timestamp, p_message text
) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  deadline timestamptz := p_local AT TIME ZONE 'America/Rio_Branco';
BEGIN
  IF auth.uid() IS NULL OR public.seacom_can('programacao.editar') IS DISTINCT FROM true THEN
    RAISE EXCEPTION 'Sem permissão para configurar inscrições' USING ERRCODE = '42501';
  END IF;
  IF p_activity IS NULL THEN
    UPDATE public.seacom_registration_settings SET closes_at = deadline, message = coalesce(p_message, '') WHERE id = 1;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM public.activities WHERE id = p_activity) THEN
      RAISE EXCEPTION 'Atividade não encontrada';
    END IF;
    UPDATE public.seacom_registration_settings
      SET activity_deadlines = CASE WHEN deadline IS NULL THEN activity_deadlines - p_activity::text
        ELSE jsonb_set(activity_deadlines, ARRAY[p_activity::text], to_jsonb(deadline)) END
      WHERE id = 1;
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.seacom_save_registration_deadline(uuid, timestamp, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seacom_save_registration_deadline(uuid, timestamp, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.seacom_enforce_registration_deadline()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  settings public.seacom_registration_settings%ROWTYPE;
  checked_at timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF NEW.registration_id IS NOT DISTINCT FROM OLD.registration_id
      AND NEW.activity_id IS NOT DISTINCT FROM OLD.activity_id THEN
      RETURN NEW;
    END IF;
  END IF;
  SELECT * INTO STRICT settings FROM public.seacom_registration_settings WHERE id = 1 FOR SHARE;
  checked_at := clock_timestamp();
  IF settings.closes_at <= checked_at THEN
    RAISE EXCEPTION 'As inscrições gerais estão encerradas.' USING ERRCODE = 'P0001';
  END IF;
  IF TG_TABLE_NAME = 'registration_activities' THEN
    IF (settings.activity_deadlines ->> (NEW.activity_id::text))::timestamptz <= checked_at THEN
      RAISE EXCEPTION 'As inscrições para uma das atividades selecionadas estão encerradas.' USING ERRCODE = 'P0001';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.seacom_enforce_registration_deadline() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS seacom_registration_deadline ON public.registrations;
CREATE TRIGGER seacom_registration_deadline BEFORE INSERT ON public.registrations
  FOR EACH ROW EXECUTE FUNCTION public.seacom_enforce_registration_deadline();
DROP TRIGGER IF EXISTS seacom_activity_registration_deadline ON public.registration_activities;
CREATE TRIGGER seacom_activity_registration_deadline BEFORE INSERT OR UPDATE OF registration_id, activity_id
  ON public.registration_activities FOR EACH ROW EXECUTE FUNCTION public.seacom_enforce_registration_deadline();

NOTIFY pgrst, 'reload schema';
COMMIT;
