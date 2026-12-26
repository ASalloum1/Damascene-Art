<?php

namespace App\ApiDocs;

use Dedoc\Scramble\Support\Generator\TypeTransformer;
use Dedoc\Scramble\Support\OperationExtensions\ParameterExtractor\ParameterExtractor;
use Dedoc\Scramble\Support\OperationExtensions\RequestBodyExtension;
use Dedoc\Scramble\Support\OperationExtensions\RulesExtractor\GeneratesParametersFromRules;
use Dedoc\Scramble\Support\OperationExtensions\RulesExtractor\ParametersExtractionResult;
use Dedoc\Scramble\Support\RouteInfo;

/**
 * Tells Scramble which fields a route takes, wherever our code reads or checks them.
 */
class DocumentFields implements ParameterExtractor
{
    use GeneratesParametersFromRules;

    public function __construct(
        private TypeTransformer $openApiTransformer,
        private RequestFields $fields,
    ) {}

    /**
     * @param  ParametersExtractionResult[]  $parameterExtractionResults
     * @return ParametersExtractionResult[]
     */
    public function handle(RouteInfo $routeInfo, array $parameterExtractionResults): array
    {
        $rules = $routeInfo->isClassBased() ? $this->fields->of($routeInfo->className(), $routeInfo->methodName()) : [];
        foreach ($parameterExtractionResults as $known) {
            foreach ($known->parameters as $parameter) {
                unset($rules[$parameter->name]); // a form request or the address says more about it
            }
        }
        if ($rules === []) {
            return $parameterExtractionResults;
        }

        return [...$parameterExtractionResults, new ParametersExtractionResult($this->makeParameters(
            rules: $rules,
            typeTransformer: $this->openApiTransformer,
            in: in_array(strtolower($routeInfo->method), RequestBodyExtension::HTTP_METHODS_WITHOUT_REQUEST_BODY, true) ? 'query' : 'body',
        ))];
    }
}
