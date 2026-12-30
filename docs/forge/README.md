# Mineblox + Forge 1.20.1 (sperimentale, collegamento verificato in CI senza mod di contenuto)

## Fase 1: incompatibilità

| #   | Problema                                                                                                            | Evidenza                                      | Stato                                |
| --- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------ |
| 1   | Mineblox accetta solo 1.21.4                                                                                        | `bridge/config.js`                            | 1.20.1 aggiunta come opzione         |
| 2   | Forge richiede il marcatore `\0FML3\0` e risposte su `fml:loginwrapper`; minecraft-protocol risponde "non compreso" | Forge `HandshakeHandler`, `pluginChannels.js` | implementato                         |
| 3   | Gli stati dei blocchi moddati risultano vuoti e senza collisione                                                    | prova con `prismarine-block` 1.20.1           | blocco pieno generico                |
| 4   | Palette diretta a 16 bit (oltre 32768 stati) letta male da prismarine-chunk                                         | prova: tutti 1 attesi, letti 1 2 4 8          | corretta                             |
| 5   | `forge:split` non è riassemblato                                                                                    | Forge `VanillaPacketSplitter`                 | canale non dichiarato                |
| 6   | Ricette e comandi moddati vengono decodificati solo in parte (nessuna eccezione)                                    | prova con pacchetti costruiti                 | **aperto**                           |
| 7   | Oggetti moddati: nome `unknown`                                                                                     | prova con `prismarine-item`                   | **aperto**                           |
| 8   | Messaggi di login propri di una mod su altri canali                                                                 | `LoginWrapper.java`                           | **non supportato**, errore esplicito |
| 9   | Entità, particelle, metadati e schermate moddate (`fml:play`)                                                       | Forge `PlayMessages`                          | **aperto**, da provare               |
| 10  | Mappa dei canali: il bridge rispecchia quelli del server; una mod che esige dati dal client può disconnetterlo      | `NetworkRegistry`                             | **rischio**                          |
| 11  | Asset, launcher e texture del frontend sono fissati a 1.21.4                                                        | `tools/`, `roblox/`                           | **aperto**                           |
| 12  | Velocity con Forge 1.13-1.20.1 richiede il plugin Ambassador                                                        | pagina Modrinth di Ambassador                 | non provato                          |

Estensione necessaria: sì. `minecraft-protocol-forge` 1.0.0 su npm non ha FML3. La versione
su GitHub (1.2.0) lo ha, ma il suo schema dello snapshot legge un campo `dummied` che
`ForgeRegistry.Snapshot.write` di 1.20.1 non scrive. Per questo c'è `bridge/forge.js`.

## Fase 2: piano

1. Connessione diretta Mineblox -> Forge (questa consegna).
2. Test reale su server Forge senza mod di contenuto, poi con una mod di blocchi.
3. Velocity + Ambassador, solo dopo che il passo 2 riesce.
4. Frontend Roblox con 1.20.1 (launcher, asset, resa del blocco generico).
5. Oggetti, ricette, comandi moddati.

## Fase 4: test riproducibile (da eseguire sul tuo computer)

Servono Node 24, Java 17, Git.

1. Scarica l'installer di Forge 1.20.1 (47.x) da files.minecraftforge.net.
2. In una cartella vuota: `java -jar forge-1.20.1-47.x-installer.jar --installServer`.
3. Leggi l'EULA di Minecraft e, se la accetti, imposta `eula=true`.
4. In `server.properties`: `online-mode=false`, `server-ip=127.0.0.1`,
   `level-type=minecraft\:flat`, `spawn-protection=0`, `difficulty=peaceful`.
5. Avvia con `run.bat` (o `./run.sh`).
6. Nel repository: `npm ci`, `npm test`, `npm run test:integration`, `npm run test:forge`.

Il risultato è in `.local/forge-smoke.json`. Criteri: handshake completato, spawn,
blocco sotto i piedi riconosciuto, movimento, 30 secondi senza disconnessioni.
Invia quel file e `logs/latest.log` del server.

Per il gateway: in `.env` metti `MC_FORGE=true`, `MC_VERSION=1.20.1`, poi `npm run dev`.

## Roblox Studio con Forge

Avvia prima il server Forge, poi `Mineblox.bat -Forge -MinecraftAssets`
(le volte successive basta `Mineblox.bat -Forge`) e premi Play in Studio.
I blocchi moddati appaiono come cubi grigi. La resa in Studio non è ancora verificata.
