-- Execute com psql em um PostgreSQL vazio e descartável.
\set ON_ERROR_STOP on
CREATE ROLE anon;
CREATE ROLE authenticated;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$
  SELECT nullif(current_setting('test.uid', true), '')::uuid
$$;
CREATE TABLE auth.users (id uuid PRIMARY KEY, email text);
CREATE FUNCTION public.seacom_can(text) RETURNS boolean LANGUAGE sql AS $$
  SELECT current_setting('test.editor', true) = 'yes' AND $1 = 'programacao.editar'
$$;
CREATE TABLE public.activities (id uuid PRIMARY KEY, is_published boolean);
CREATE TABLE public.participants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), full_name text, email text,
  course text, institution text, student_id text, phone text
);
CREATE TABLE public.registrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), participant_id uuid REFERENCES public.participants,
  status text, protocol text DEFAULT gen_random_uuid()::text, created_at timestamptz DEFAULT now()
);
CREATE TABLE public.registration_activities (
  registration_id uuid REFERENCES public.registrations, activity_id uuid REFERENCES public.activities,
  PRIMARY KEY (registration_id, activity_id)
);
\ir ../SQL-INSCRICOES-REAIS-SEM-CONFIRMACAO.sql
\ir ../SQL-ENCERRAR-INSCRICOES.sql

DO $$
DECLARE
  first_id uuid := gen_random_uuid();
  second_id uuid := gen_random_uuid();
  first_user uuid := gen_random_uuid();
  second_user uuid := gen_random_uuid();
  first_protocol text;
BEGIN
  INSERT INTO public.activities VALUES (first_id, true), (second_id, true);
  INSERT INTO auth.users VALUES (first_user, 'primeira@example.test'), (second_user, 'segunda@example.test');
  PERFORM set_config('test.uid', first_user::text, true);
  first_protocol := public.seacom_register_participant(ARRAY[first_id], 'Curso', 'Pessoa Um', 'UFAC', '(68) 99999-9999', '1');

  BEGIN
    PERFORM public.seacom_save_registration_deadline(NULL, NULL, 'Sem permissão');
    RAISE EXCEPTION 'Permissão administrativa ignorada' USING ERRCODE = 'XX000';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  PERFORM set_config('test.editor', 'yes', true);
  PERFORM public.seacom_save_registration_deadline(second_id, '2000-01-01 00:00', NULL);
  BEGIN
    PERFORM public.seacom_register_participant(ARRAY[second_id], 'Curso', 'Pessoa Um', 'UFAC', '(68) 99999-9999', '1');
    RAISE EXCEPTION 'Atividade encerrada foi adicionada' USING ERRCODE = 'XX000';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%atividades selecionadas%' THEN RAISE; END IF;
  END;

  PERFORM public.seacom_save_registration_deadline(NULL, '2000-01-01 00:00', 'Aviso ao público');
  IF NOT EXISTS (SELECT 1 FROM public.seacom_registration_settings
      WHERE closes_at = '2000-01-01 05:00+00'::timestamptz AND message = 'Aviso ao público') THEN
    RAISE EXCEPTION 'Horário ou aviso gravado incorretamente';
  END IF;

  PERFORM set_config('test.uid', second_user::text, true);
  BEGIN
    PERFORM public.seacom_register_participant(ARRAY[first_id], 'Curso', 'Pessoa Dois', 'UFAC', '(68) 99999-9999', '2');
    RAISE EXCEPTION 'Inscrição geral encerrada foi aceita' USING ERRCODE = 'XX000';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM NOT LIKE '%inscrições gerais%' THEN RAISE; END IF;
  END;
  IF (SELECT count(*) FROM public.participants) <> 1 OR
     (SELECT count(*) FROM public.registration_activities) <> 1 OR
     NOT EXISTS (SELECT 1 FROM public.registrations WHERE protocol = first_protocol) THEN
    RAISE EXCEPTION 'Uma tentativa bloqueada modificou os registros existentes';
  END IF;

  PERFORM public.seacom_save_registration_deadline(NULL, NULL, 'Aviso ao público');
  PERFORM public.seacom_save_registration_deadline(second_id, NULL, NULL);
  PERFORM public.seacom_register_participant(ARRAY[second_id], 'Curso', 'Pessoa Dois', 'UFAC', '(68) 99999-9999', '2');
  IF (SELECT count(*) FROM public.registration_activities) <> 2 THEN
    RAISE EXCEPTION 'Inscrição não foi aceita após reabrir';
  END IF;
END;
$$;
