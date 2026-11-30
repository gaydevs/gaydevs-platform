{{ count($reviewUrls) === 1 ? '1 candidatura aguarda' : count($reviewUrls).' candidaturas aguardam' }} avaliação. Acesse a área administrativa autenticada para analisar:

@foreach ($reviewUrls as $reviewUrl)
- {{ $reviewUrl }}
@endforeach
