# Como rodar o projeto

## Pré-requisitos

- Python 3.10 ou superior
- Git instalado
- Conta na Anthropic com API key ativa → [console.anthropic.com](https://console.anthropic.com)
- Conta no GitHub com acesso ao repositório privado

---

## 1. Clonar o repositório

```powershell
git clone https://github.com/seu-usuario/blow-pipeline-teste.git
cd blow-pipeline-teste
```

> Na primeira vez em um computador novo, o Git pode pedir autenticação.
> Se tiver o GitHub CLI instalado, rode `gh auth login` antes do clone.

---

## 2. Criar o ambiente virtual (venv)

```powershell
python -m venv .venv
```

**Ativar o venv:**

```powershell
# Windows PowerShell
.venv\Scripts\Activate.ps1

# Windows CMD
.venv\Scripts\activate.bat

# Linux / macOS
source .venv/bin/activate
```

Quando o venv estiver ativo, o terminal mostra `(.venv)` no início da linha:

```
(.venv) PS C:\Users\joaof\Documents\Blow\...>
```

> **Importante:** o venv precisa estar ativo toda vez que for rodar o projeto.
> Se fechar o terminal, ative novamente com o comando acima.

**Desativar quando terminar (opcional):**

```powershell
deactivate
```

---

## 3. Instalar dependências

Com o venv ativo:

```powershell
pip install -r requirements.txt
```

Só precisa fazer isso uma vez por máquina (ou quando o `requirements.txt` mudar).

---

## 4. Configurar a API key

Copie o arquivo de exemplo:

```powershell
# Windows PowerShell
Copy-Item .env.example .env

# Linux / macOS
cp .env.example .env
```

Abra o `.env` em qualquer editor de texto e substitua o valor:

```
ANTHROPIC_API_KEY=sk-ant-SUA_CHAVE_AQUI
```

Sua chave está em → [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys)

> O arquivo `.env` está no `.gitignore` — ele **nunca vai pro GitHub**.
> Você precisa recriar ele em cada máquina nova. Nunca compartilhe a chave.

---

## 5. Rodar o pipeline

Coloque o PDF que quer testar dentro da pasta `pdfs_teste/`.

```powershell
# Roda com o PDF padrão (pdfs_teste/tabela_exemplo.pdf)
python main.py

# Roda com um PDF específico
python main.py pdfs_teste\nome_do_arquivo.pdf

# Roda e mostra o raciocínio interno do auditor (verboso)
python main.py pdfs_teste\nome_do_arquivo.pdf --show-thinking
```

---

## 6. Atualizar o código (puxar mudanças do GitHub)

Quando outra pessoa ou outra máquina tiver subido alterações:

```powershell
git pull
```

Se o `requirements.txt` mudou junto, rode também:

```powershell
pip install -r requirements.txt
```

---

## 7. Salvar alterações no GitHub

Quando você editar arquivos (ex: ajustes nos prompts):

```powershell
# Ver o que mudou
git status

# Adicionar os arquivos alterados
git add .

# Criar o commit com uma mensagem descritiva
git commit -m "ajuste no prompt_base1 para empreendimento X"

# Enviar pro GitHub
git push
```

---

## Estrutura de pastas

```
blow_pipeline_teste/
├── main.py              ← orquestrador, ponto de entrada
├── config.py            ← modelos, temperatures, tolerâncias
├── helpers.py           ← I/O e parser de JSON
├── leitora.py           ← função das leitoras
├── comparador.py        ← comparação entre os dois JSONs
├── auditor.py           ← função do auditor
├── prompts/
│   ├── prompt_base1_pdf.md      ← prompt Leitora 1
│   ├── prompt_base2_pdf.md      ← prompt Leitora 2
│   └── prompt_base3_auditor.md  ← prompt Auditor
├── pdfs_teste/          ← coloque seus PDFs aqui
├── .env                 ← API key (não vai pro GitHub)
├── .env.example         ← modelo do .env (vai pro GitHub)
├── requirements.txt     ← dependências Python
└── .gitignore           ← arquivos ignorados pelo Git
```

---

## Resolução de problemas comuns

**`gh` ou `git` não reconhecido após instalação:**
Feche e reabra o terminal. Ou force o reload do PATH:
```powershell
$env:PATH = [System.Environment]::GetEnvironmentVariable("PATH","Machine") + ";" + [System.Environment]::GetEnvironmentVariable("PATH","User")
```

**Erro de política de execução no PowerShell:**
```powershell
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser
```

**`ModuleNotFoundError: No module named 'anthropic'`:**
O venv não está ativo. Rode `.venv\Scripts\Activate.ps1` e tente de novo.

**`ANTHROPIC_API_KEY não definida`:**
O arquivo `.env` não foi criado ou está sem a chave. Verifique com:
```powershell
Get-Content .env
```

**`PDF não encontrado`:**
Confirme que o arquivo está dentro de `pdfs_teste/` e que o nome está correto (incluindo extensão `.pdf`).
