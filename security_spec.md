# Especificação de Segurança Firestore — Orbe

## 1. Invariantes de Dados

1. **Acesso estrito ao dono verificado**: Nenhum usuário não autenticado ou com `email_verified != true` pode ler ou gravar documentos em `/users/{userId}` ou `/users/{userId}/preferences/{prefId}`.
2. **Proibição de listagem global**: `allow list` é explicitamente `false` em `/users` e `/users/{userId}/preferences` para evitar enumeração de contas ou raspagem de e-mails.
3. **Documento pai obrigatório**: Preferências em `/users/{userId}/preferences/app` só podem ser criadas se o documento pai `/users/{userId}` já existir e o `prefId` for estritamente `'app'`.
4. **Integridade de identidade e imutabilidade**: `uid` e `createdAt` devem corresponder a `request.auth.uid` e `request.time` na criação, permanecendo imutáveis em qualquer atualização; `updatedAt` deve sempre igualar `request.time`.
5. **Bloqueio de campos extras (Shadow Fields) e limites**: Tanto o perfil quanto o documento de preferências (incluindo os mapas aninhados `features` e `position`) restringem exatamente as chaves permitidas, tipos e tamanhos máximos.

## 2. Payloads Adversariais ("Dirty Dozen")

1. **Spoofing de UID na criação de perfil**: Usuário A tenta criar `/users/userB` com `uid: "userB"` -> `PERMISSION_DENIED`.
2. **Spoofing de `uid` no payload**: Usuário A tenta criar `/users/userA` com `uid: "admin"` -> `PERMISSION_DENIED`.
3. **Leitura de PII de terceiros**: Usuário A tenta dar `get` em `/users/userB` -> `PERMISSION_DENIED`.
4. **Listagem de usuários**: Usuário autenticado tenta `list` em `/users` -> `PERMISSION_DENIED`.
5. **E-mail não verificado**: Token com `email_verified: false` tenta criar perfil ou gravar preferências -> `PERMISSION_DENIED`.
6. **Campo fantasma (`isAdmin: true`)**: Usuário envia `{ ...validProfile, isAdmin: true }` -> `PERMISSION_DENIED`.
7. **Falsificação de timestamp**: Cliente envia `createdAt` manual no passado em vez de `serverTimestamp()` -> `PERMISSION_DENIED`.
8. **Alteração de `createdAt` em update**: Cliente tenta modificar `createdAt` durante atualização -> `PERMISSION_DENIED`.
9. **ID de preferências arbitrário**: Cliente tenta criar `/users/userA/preferences/extra` -> `PERMISSION_DENIED`.
10. **Registro órfão**: Cliente tenta criar `/users/userA/preferences/app` antes de existir `/users/userA` -> `PERMISSION_DENIED`.
11. **Envenenamento de valores**: Cliente envia `focusDefaultMinutes: 9999` ou `globalShortcut` com > 64 caracteres ou `photoURL` > 1000 caracteres -> `PERMISSION_DENIED`.
12. **Campo extra dentro de `features` ou `position`**: Cliente envia `features.secretFlag: true` ou `position.preset: "invalid"` -> `PERMISSION_DENIED`.
