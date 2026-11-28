<?php

namespace App\Services;

use App\Models\Applicant;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use libphonenumber\NumberParseException;
use libphonenumber\PhoneNumberFormat;
use libphonenumber\PhoneNumberUtil;

class ApplicationData
{
    public const STEPS = ['identification', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms', 'ready', 'submitted'];

    // Steps saved by PATCH /applications/steps/{step}; 'ready' and 'submitted' are not editable.
    public const EDITABLE_STEPS = ['identification', 'whatsapp', 'profiles', 'origin', 'collaboration', 'terms'];

    public function __construct(private ApplicationProfileUrl $urls, private ApplicationTerms $terms) {}

    public function identification(array $data): array
    {
        return Validator::make($data, [
            'first_name' => ['required', 'string', 'max:100'],
            'last_name' => ['required', 'string', 'max:100'],
        ])->validate();
    }

    // The WhatsApp number added to the groups has its own step.
    public function whatsapp(array $data): array
    {
        $values = Validator::make($data, [
            'whatsapp' => ['required', 'string', 'max:40'],
        ])->validate();
        // libphonenumber (Google's numbering metadata) validates per country; numbers without "+" are Brazilian.
        $phone = trim($values['whatsapp']);
        if (! preg_match('/^\+?[0-9 ().-]+$/D', $phone)) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone com DDD ou código internacional.']);
        }
        $util = PhoneNumberUtil::getInstance();
        try {
            $number = $util->parse($phone, 'BR');
        } catch (NumberParseException) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone válido.']);
        }
        if (! $util->isValidNumber($number)) {
            throw ValidationException::withMessages(['whatsapp' => 'Informe um telefone válido.']);
        }
        $values['whatsapp'] = $util->format($number, PhoneNumberFormat::E164);

        return $values;
    }

    public function profiles(array $data): array
    {
        $values = Validator::make($data, [
            'linkedin' => ['required', 'string', 'max:2048'],
            'github' => ['nullable', 'string', 'max:2048'],
            'instagram' => ['nullable', 'string', 'max:2048'],
            'github_skip_confirmed' => ['sometimes', 'boolean'],
        ])->validate();
        $result = [];
        foreach (['linkedin', 'github', 'instagram'] as $network) {
            $result[$network] = $this->urls->normalize($network, $values[$network] ?? null);
        }
        if ($result['linkedin'] === null) {
            throw ValidationException::withMessages(['linkedin' => 'LinkedIn é obrigatório.']);
        }
        if ($result['github'] === null && ! ($values['github_skip_confirmed'] ?? false)) {
            throw ValidationException::withMessages(['github' => 'Confirme que deseja continuar sem GitHub.']);
        }

        return $result;
    }

    public function origin(array $data): array
    {
        return Validator::make($data, [
            'referral_source' => ['required', 'string', 'max:255'],
        ])->validate();
    }

    // Optional areas and free text (none means no interest); both area answers are always recorded.
    public function collaboration(array $data): array
    {
        $values = Validator::make($data, [
            'collaboration_community' => ['required', 'boolean'],
            'collaboration_platform' => ['required', 'boolean'],
            'collaboration_other' => ['nullable', 'string', 'max:500'],
        ])->validate();
        $values['collaboration_other'] = filled($values['collaboration_other'] ?? null) ? trim($values['collaboration_other']) : null;
        $values['collaboration_interest'] = (bool) $values['collaboration_community'] || (bool) $values['collaboration_platform']
            || $values['collaboration_other'] !== null;

        return $values;
    }

    public function validateSubmission(Applicant $applicant): void
    {
        if ($applicant->current_step !== 'ready') {
            throw ValidationException::withMessages(['step' => 'Conclua todas as etapas.']);
        }
        $values = $this->fields($applicant);
        $this->identification($values);
        $this->whatsapp($values);
        $this->profiles($values);
        $this->origin($values);
        $this->collaboration($values);
        $this->terms->ensureCurrent($applicant);
    }

    public function fields(Applicant $a): array
    {
        return [
            'email' => $a->email, 'first_name' => $a->first_name, 'last_name' => $a->last_name,
            'whatsapp' => $a->whatsapp, 'linkedin' => $a->linkedin, 'github' => $a->github,
            'instagram' => $a->instagram, 'referral_source' => $a->referral_source,
            'collaboration_interest' => $a->collaboration_interest,
            'collaboration_community' => $a->collaboration_community,
            'collaboration_platform' => $a->collaboration_platform,
            'collaboration_other' => $a->collaboration_other,
            'github_skip_confirmed' => $a->github_skip_confirmed_at !== null,
        ];
    }
}
