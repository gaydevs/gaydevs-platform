<?php

namespace App\Services;

use App\Models\Applicant;
use Illuminate\Validation\ValidationException;

class ApplicationTerms
{
    // Only a human-reviewed release may replace the draft and set this to true.
    public const FINALIZED = false;

    public const VERSION = '2026-11-28-draft-5';

    public const PRIVACY_VERSION = '2026-11-28-draft-5';

    public const PROPOSAL_VERSION = '2026-11-28-draft-1';

    public const ENTRY_CONSENTS = ['personal_data', 'community'];

    // Simple checks of the final step; entry consents were already recorded on the e-mail screen.
    public const TERMS_STEP_CONSENTS = ['gay', 'developer', 'sfw', 'nsfw'];

    public function texts(): array
    {
        return [
            'gay' => 'sou gay',
            'developer' => 'trabalho ou estudo com desenvolvimento de software',
            'community' => 'Conheço a proposta de uma comunidade engajada e coesa, não necessariamente grande.',
            'sfw' => 'Li e aceito as regras básicas do grupo principal SFW, primeiro grupo de ingresso: respeito, convivência e ausência de conteúdo adulto ou flerte.',
            'nsfw' => 'Respeitarei a restrição de conteúdo adulto e flerte ao único grupo NSFW.',
            'personal_data' => 'Autorizo o tratamento dos meus dados pessoais e sensíveis, inclusive a informação sobre orientação sexual, para analisar minha candidatura, administrar a comunidade e conhecer o perfil dos integrantes, conforme o aviso de privacidade.',
        ];
    }

    public function publicData(): array
    {
        return [
            'version' => self::PRIVACY_VERSION,
            'proposal' => [
                'version' => self::PROPOSAL_VERSION,
                'paragraphs' => [
                    'O gaydevs surgiu da necessidade de encontrar apoio mútuo e sem julgamentos num setor de tecnologia dominado por homens brancos, héteros e conservadores. A gente queria ter com quem falar de carreira, tirar dúvidas e dividir os perrengues da vida dev sem precisar explicar o que é ser gay nesse meio.',
                    'Desse apoio nasceram amizades, as partidas online do jogaydev, os meetups e os rolês. A gente também passou a ir em comitiva a eventos de tecnologia e criou espaços como os gdevs talks e o gdevs summit pra trocar conhecimento, de conversas sobre carreira a propostas de apresentações técnicas.',
                    'O apoio continua no dia a dia, na troca de vagas, indicações e experiências. Tem espaço pra participar do seu jeito: jogar com a galera, compartilhar uma oportunidade ou puxar o próximo encontro.',
                ],
            ],
            'privacy_notice' => 'Usamos seus dados pessoais e sensíveis para analisar a candidatura, administrar a comunidade e conhecer o perfil dos integrantes. Consulte a política de privacidade e fale com a administração pelos contatos do rodapé.',
            'privacy_sections' => [
                ['id' => 'responsavel', 'title' => 'Responsável e contato', 'text' => 'A pessoa física responsável pela administração do GayDevs é a controladora dos dados. Sua identificação e o atendimento aos titulares estão disponíveis pelos canais de contato da administração no rodapé de todas as páginas.'],
                ['id' => 'dados', 'title' => 'Dados e finalidades', 'text' => 'Tratamos e-mail, nome, WhatsApp, links de perfis, origem da candidatura, interesse em colaboração, aceites, etapas e decisões para cadastro, admissão e administração da comunidade. Como a comunidade é gay, participar dela revela diversidade sexual da pessoa. Por isso, esse dado é sensível por natureza. Não é possível administrar a comunidade sem tratar dados sensíveis. Usamos consentimento específico para os dados da candidatura; registros de autenticação, cookies necessários, IP e controles antispam servem à segurança, à prevenção de fraude e ao funcionamento da plataforma. Não publicamos dados de candidatos.'],
                ['id' => 'perfis', 'title' => 'Perfis externos', 'text' => 'Consultamos os perfis que você informa e os dados a que temos acesso legítimo, inclusive informações não públicas disponibilizadas por você, para validar links e analisar candidaturas. Não solicitamos senhas nem contornamos restrições de acesso. A composição do perfil da comunidade usa informações necessárias a essa finalidade, preferencialmente agregadas.'],
                ['id' => 'compartilhamento', 'title' => 'Acesso e compartilhamento', 'text' => 'Os dados cadastrais são acessíveis à administração autorizada. Hospedagem, e-mail e proteção antispam processam os dados necessários à operação; a validação do GitHub consulta o identificador informado. Esses serviços podem envolver tratamento fora do Brasil. Não comercializamos dados pessoais nem publicamos candidaturas.'],
                ['id' => 'retencao', 'title' => 'Retenção e segurança', 'text' => 'Preservamos registros enquanto necessários às finalidades informadas, ao histórico e à prevenção de fraudes e abusos, com fundamento legal aplicável e acesso restrito. Não há exclusão automática. Quando a conservação deixar de ser justificada, avaliamos eliminação ou anonimização, inclusive por solicitação.'],
                ['id' => 'direitos', 'title' => 'Seus direitos', 'text' => 'Você pode solicitar gratuitamente confirmação e acesso, correção, anonimização, bloqueio ou eliminação quando cabível, informação sobre compartilhamento, portabilidade conforme regulamentação, revisão de decisões automatizadas quando aplicável, revogação do consentimento e informações sobre suas consequências. A recusa ou revogação dos aceites necessários pode impedir a candidatura ou a continuidade da participação. Você também pode peticionar à ANPD. Contate a administração pelos links do rodapé.'],
            ],
            'consents' => collect($this->texts())->map(fn ($text, $key) => ['key' => $key, 'version' => $this->versionFor($key), 'text' => $text])->values()->all(),
        ];
    }

    public function versionFor(string $key): string
    {
        return match ($key) {
            'personal_data' => self::PRIVACY_VERSION,
            'community' => self::PROPOSAL_VERSION,
            default => self::VERSION,
        };
    }

    public function validateAcceptance(array $acceptances, array $keys): void
    {
        foreach ($keys as $key) {
            if (($acceptances[$key] ?? null) !== $this->versionFor($key)) {
                throw ValidationException::withMessages(['consents' => 'Confirme todos os aceites da versão atual.']);
            }
        }
    }

    public function record(Applicant $applicant, array $keys, ?array $openedDocuments = null, ?array $scrolledDocuments = null): void
    {
        foreach ($keys as $key) {
            $version = $this->versionFor($key);
            $isDocument = in_array($key, self::ENTRY_CONSENTS, true);
            $opened = $openedDocuments !== null && $isDocument
                ? ($openedDocuments[$key] ?? null) === $version
                : null;
            $maxScrollPercent = $scrolledDocuments !== null && $isDocument && $opened === true
                ? ($scrolledDocuments[$key] ?? null)
                : null;
            $record = $applicant->consents()->firstOrCreate(
                ['consent_key' => $key, 'version' => $version],
                [
                    'accepted_at' => now(),
                    'document_version' => $isDocument ? $version : null,
                    'document_opened' => $opened,
                    'document_max_scroll_percent' => $maxScrollPercent,
                ],
            );
            if ($isDocument) {
                $record->document_version = $version;
                $record->document_opened = $opened === true ? true : ($record->document_opened ?? $opened);
                if ($maxScrollPercent !== null) {
                    $record->document_max_scroll_percent = max($record->document_max_scroll_percent ?? 0, $maxScrollPercent);
                }
                if ($record->isDirty()) {
                    $record->save();
                }
            }
        }
    }

    public function ensureCurrent(Applicant $applicant): void
    {
        $current = $applicant->consents()->get(['consent_key', 'version'])
            ->filter(fn ($consent) => $consent->version === $this->versionFor($consent->consent_key));
        $this->validateAcceptance($current->pluck('version', 'consent_key')->all(), array_keys($this->texts()));
    }
}
