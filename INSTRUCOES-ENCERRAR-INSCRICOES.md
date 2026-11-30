# Encerramento de inscrições

## Implantação

1. Valide em homologação com o mesmo schema do site. A migração usa as tabelas `activities`, `registrations` e `registration_activities`, além da função `seacom_can(text)` já utilizada pelo painel.
2. Execute somente `SQL-ENCERRAR-INSCRICOES.sql` no editor SQL do Supabase desse ambiente. A migração instala os bloqueios no banco, inclusive para requisições feitas por versões anteriores do formulário. Na primeira execução, os prazos ficam vazios.
3. Publique o frontend atualizado pelo fluxo de implantação do projeto, usando as configurações Supabase do mesmo ambiente. Use `npm ci` e `npm run build` para preparar a pasta `dist`.
4. Em **Criar Programação → Encerramento das inscrições**, salve a data e a hora no horário de Rio Branco e escreva o aviso ao público. Escolha **Todas as inscrições** para editar o prazo geral e o aviso. Selecione uma atividade para definir o prazo dela.
5. Use **Reabrir e remover prazo** para limpar o prazo selecionado ou salve uma data futura. Uma atividade precisa respeitar tanto seu prazo quanto o prazo geral. O aviso aparece na aba **Inscrição** também após o encerramento. Para removê-lo, apague o texto e salve.

## Testes

- Execute `node --test tests/registrationDeadlines.test.mjs` com Node 24 para verificar o instante-limite, a remoção do prazo e a exibição do horário local.
- Em PostgreSQL vazio e descartável, com permissão para criar roles, execute `psql -d BANCO_DESCARTAVEL -f tests/registration-deadlines.sql`. O teste cria tabelas mínimas e carrega a RPC original e a migração.
- Em homologação, crie uma inscrição para uma atividade aberta e anote o protocolo. Configure outra atividade com prazo vencido e confirme que o formulário impede a seleção e que a RPC rejeita a adição. Agende o prazo geral para alguns minutos à frente e confirme que ao chegar o horário uma chamada de inscrição já é recusada pelo banco e o aviso continua visível. Consulte o protocolo e registre presença de um participante já inscrito pelo fluxo usual. Reabra os dois prazos e confirme uma inscrição nova. Confira que um usuário sem permissão de edição de programação recebe erro ao chamar a função administrativa.
