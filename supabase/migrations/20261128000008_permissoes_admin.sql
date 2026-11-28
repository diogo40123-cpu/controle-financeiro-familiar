-- O papel administrativo (service_role, usado só nos scripts locais) também
-- precisa usar as funções auxiliares chamadas pelos triggers (carimbo, histórico).
grant usage on schema app to service_role;
grant execute on all functions in schema app to service_role;
