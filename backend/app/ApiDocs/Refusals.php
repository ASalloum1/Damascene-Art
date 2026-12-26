<?php

namespace App\ApiDocs;

use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Http\JsonResponse;
use Illuminate\Validation\ValidationException;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\Scalar;
use PhpParser\NodeFinder;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Throwable;

/**
 * The refusals a route can answer with, read from the code it can run.
 *
 * It lists every refusal on the way, so a few can only happen on another route that shares the code.
 */
final class Refusals
{
    private const NOT_FOUND = ['findOrFail', 'firstOrFail'];

    /** @var array<string, bool> */
    private array $toldRefusals = [];

    public function __construct(private AppCode $code) {}

    /** @return list<Refusal> */
    public function of(string $class, string $name): array
    {
        $refusals = $seen = [];
        $method = $this->code->method($class, $name);
        $waiting = $method ? [new Step($method)] : [];
        while ($step = array_shift($waiting)) {
            $id = $step->id(callMatters: $this->refusesAsTold($step->method));
            if (isset($seen[$id])) {
                continue;
            }
            $seen[$id] = true;
            foreach ($this->code->callNodesIn($step->method) as $node) {
                $refusals = [...$refusals, ...$this->refusalsAt($node, $step, $step->translated->and($this->translation($node, $step->method)))];
            }
            foreach ($this->code->callsIn($step->method) as $call) {
                $waiting[] = new Step($call->target, $step->translated->and($this->translation($call->node, $step->method)), $call, $step);
            }
        }

        return $refusals;
    }

    /** Whether a method refuses with a text or a status that its caller hands it. */
    private function refusesAsTold(AppMethod $method): bool
    {
        return $this->toldRefusals[$method->id()] ??= array_any($this->code->callNodesIn($method), fn (Expr\CallLike $node): bool => ($node instanceof Expr\New_ || $node instanceof Expr\FuncCall || in_array(AppCode::calledName($node), ['json', 'withMessages'], true))
            && array_any((new NodeFinder)->findInstanceOf($node->getArgs(), Expr\Variable::class), fn (Expr\Variable $variable): bool => array_any($method->node->params, fn (Node\Param $parameter): bool => $parameter->var->name === $variable->name && $parameter->type instanceof Node\Identifier)));
    }

    /** @return list<Refusal> */
    private function refusalsAt(Expr\CallLike $node, Step $step, Translated $translated): array
    {
        if ($node instanceof Expr\New_) {
            $class = $node->class instanceof Node\Name ? $node->class->toString() : '';

            return match (true) {
                is_a($class, HttpExceptionInterface::class, true) => $translated->httpExceptions ? $this->exception($node, $step) : [],
                is_subclass_of($class, HttpResponseException::class) => $this->ownAnswer($node, $step),
                default => [],
            };
        }
        if ($node instanceof Expr\FuncCall) {
            $first = match ($node->name instanceof Node\Name ? $node->name->getLast() : '') {
                'abort' => 0, 'abort_if', 'abort_unless' => 1, default => null,
            };

            return $first !== null && $translated->httpExceptions ? $this->withStatus($node->args[$first]->value, $node->args[$first + 1]->value ?? null, $step) : [];
        }
        $name = AppCode::calledName($node);
        if (in_array($name, self::NOT_FOUND, true)) {
            return $translated->missingRecords ? [new Refusal(404, ['Resource not found.'])] : [];
        }
        if ($node instanceof Expr\StaticCall && $node->class instanceof Node\Name && $node->class->toString() === ValidationException::class) {
            // The answer's `message` is the first of them: ValidationException::summarize().
            $texts = array_merge(...array_map(fn (Node\ArrayItem $item): array => $this->texts($item->value, $step), $this->itemsOf($node->args[0]->value, $step)));

            return [new Refusal(422, $texts, ['errors' => null])];
        }

        if ($name === 'add' && $node instanceof Expr\MethodCall && AppCode::calledName($node->var) === 'errors') { // on a validator
            return [new Refusal(422, $this->texts($node->args[1]->value, $step), ['errors' => null])];
        }

        return $name === 'json' && count($node->args) > 1
            ? $this->jsonAnswer($this->itemsOf($node->args[0]->value, $step), $node->args[1]->value, $step)
            : [];
    }

    /** @return list<Refusal> */
    private function exception(Expr\New_ $node, Step $step): array
    {
        $arguments = array_map(fn (Node\Arg $argument): Expr => $argument->value, $node->getArgs());
        if (count($arguments) > 1) {
            return $this->withStatus($arguments[0], $arguments[1], $step);
        }
        try {
            $exception = $this->code->value($node, $step->method);

            return [new Refusal($exception->getStatusCode(), array_filter([$exception->getMessage()]))];
        } catch (Throwable) {
            return [];
        }
    }

    /** @return list<Refusal> */
    private function ownAnswer(Expr\New_ $node, Step $step): array
    {
        try {
            $response = $this->code->value($node, $step->method)->getResponse();
        } catch (Throwable) {
            return [];
        }
        $answer = $response instanceof JsonResponse ? $response->getData(true) : [];

        return [new Refusal($response->getStatusCode(), array_filter([$answer['message'] ?? null]), array_diff_key($answer, ['message' => true]))];
    }

    /**
     * The fields an answer is put together from, also those it gets only in some cases or from the caller.
     *
     * @return list<Node\ArrayItem>
     */
    private function itemsOf(Expr $body, Step $step): array
    {
        return match (true) {
            $body instanceof Expr\Array_ => array_merge(...array_map(fn (Node\ArrayItem $item): array => $item->unpack ? $this->itemsOf($item->value, $step) : [$item], $body->items)),
            $body instanceof Expr\BinaryOp\Plus => [...$this->itemsOf($body->left, $step), ...$this->itemsOf($body->right, $step)],
            $body instanceof Expr\Ternary => [...$this->itemsOf($body->if ?? $body->cond, $step), ...$this->itemsOf($body->else, $step)],
            $body instanceof Expr\Variable && is_string($body->name) => ($given = $step->given($body->name)) ? $this->itemsOf(...$given) : [],
            default => [],
        };
    }

    /**
     * @param  list<Node\ArrayItem>  $items
     * @return list<Refusal>
     */
    private function jsonAnswer(array $items, Expr $status, Step $step): array
    {
        $message = null;
        $fields = [];
        foreach ($items as $item) {
            if (! $item->key instanceof Scalar\String_) {
                continue;
            }
            if ($item->key->value === 'message') {
                $message = $item->value;
            } else {
                $value = $item->value instanceof Expr\Variable ? $step->given((string) $item->value->name)[0] ?? $item->value : $item->value;
                $fields[$item->key->value] = $value instanceof Scalar\String_ || $value instanceof Expr\ClassConstFetch ? $this->text($value, $step->method) : null;
            }
        }

        return array_map(
            fn (Refusal $refusal): Refusal => new Refusal($refusal->status, $refusal->messages, $fields),
            $this->withStatus($status, $message, $step),
        );
    }

    /** @return list<Refusal> */
    private function withStatus(Expr $status, ?Expr $message, Step $step): array
    {
        if ($status instanceof Expr\Variable && $rows = $this->tableRows($status, $step->method)) {
            return array_map(fn (array $row): Refusal => new Refusal($row[0], [$row[1]]), $rows);
        }
        if ($status instanceof Expr\Variable && $given = $step->given($status->name)) {
            [$status, $from] = $given;
        }
        try {
            $value = $this->code->value($status, ($from ?? $step)->method);
        } catch (Throwable) {
            return [];
        }

        return is_int($value) && $value >= 400 ? [new Refusal($value, $message ? $this->texts($message, $step) : [])] : [];
    }

    /**
     * The rows behind `[$status, $message] = self::TABLE[$reason]`.
     *
     * @return list<array{int, string}>
     */
    private function tableRows(Expr\Variable $status, AppMethod $method): array
    {
        foreach ((new NodeFinder)->findInstanceOf([$method->node], Expr\Assign::class) as $assign) {
            if (($assign->var instanceof Expr\List_ || $assign->var instanceof Expr\Array_) && $assign->expr instanceof Expr\ArrayDimFetch
                && $assign->expr->var instanceof Expr\ClassConstFetch && ($assign->var->items[0]->value->name ?? null) === $status->name) {
                return array_values($this->code->value($assign->expr->var, $method));
            }
        }

        return [];
    }

    /**
     * The texts an expression can give, with «…» for the parts only a real request fills in.
     *
     * @return list<string>
     */
    private function texts(Expr $expression, Step $step): array
    {
        if ($expression instanceof Expr\Ternary) {
            return [...$this->texts($expression->if ?? $expression->cond, $step), ...$this->texts($expression->else, $step)];
        }
        if ($expression instanceof Expr\Match_) {
            return array_merge(...array_map(fn (Node\MatchArm $arm): array => $this->texts($arm->body, $step), $expression->arms));
        }
        if ($expression instanceof Expr\Variable && is_string($expression->name)) {
            if ($assigned = $this->code->assignedTo($expression->name, $expression, $step->method)) {
                return $this->texts($assigned, $step);
            }

            return ($given = $step->given($expression->name)) ? $this->texts(...$given) : [];
        }
        $text = $this->text($expression, $step->method);

        return trim($text, '… .') === '' ? [] : [$text];
    }

    private function text(Expr $expression, AppMethod $method): string
    {
        if ($expression instanceof Expr\BinaryOp\Concat) {
            return $this->text($expression->left, $method).$this->text($expression->right, $method);
        }
        if ($expression instanceof Scalar\InterpolatedString) {
            return implode('', array_map(fn (Node $part): string => $part instanceof Node\InterpolatedStringPart ? $part->value : '…', $expression->parts));
        }
        if ($expression instanceof Expr\FuncCall && $expression->name instanceof Node\Name && $expression->name->getLast() === 'sprintf') {
            return (string) preg_replace('/%(\d+\$)?[-+0-9.]*[a-zA-Z]/', '…', $this->text($expression->args[0]->value, $method));
        }
        if ($expression instanceof Scalar\String_ || $expression instanceof Expr\ClassConstFetch) {
            $value = $this->code->value($expression, $method);

            return is_scalar($value) ? (string) $value : '…';
        }

        return '…';
    }

    /** What the wrapper around this point of a method does with the exceptions thrown there. */
    private function translation(Node $node, AppMethod $method): Translated
    {
        for ($inner = $node; $outer = $inner->getAttribute('parent'); $inner = $outer) {
            if (! $inner instanceof Node\Arg || ! $outer instanceof Expr\MethodCall
                || ! ($inner->value instanceof Node\FunctionLike || $inner->value === $node && $node instanceof Expr\CallLike && $node->isFirstClassCallable())) {
                continue;
            }
            if (AppCode::calledName($outer) === 'handleRequestFailure') {
                return Translated::by($outer);
            }
            foreach ($this->code->callsIn($method) as $call) {
                if ($call->node === $outer) {
                    foreach ($this->code->callNodesIn($call->target) as $wrapped) {
                        if ($wrapped instanceof Expr\MethodCall && AppCode::calledName($wrapped) === 'handleRequestFailure') {
                            return Translated::by($wrapped, array_map($call->target->parameterName(...), array_keys($call->arguments())));
                        }
                    }
                }
            }
        }

        return new Translated;
    }
}
