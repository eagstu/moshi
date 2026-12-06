#!/usr/bin/env node
/** Processo em segundo plano que mantém a conexão SSHX aberta. */
import { serve } from "../lib/daemon.js";

const [sockPath, urlString] = process.argv.slice(2);
if (!sockPath || !urlString) process.exit(1);

serve(sockPath, urlString).catch(() => process.exit(1));
