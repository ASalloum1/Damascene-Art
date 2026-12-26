<?php

namespace App\ApiDocs;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PhpParser\Node;
use PhpParser\Node\Expr;
use PhpParser\Node\FunctionLike;
use PhpParser\Node\Stmt;
use PhpParser\Node\Stmt\ClassLike;
use PhpParser\NodeFinder;
use PhpParser\NodeTraverser;
use PhpParser\NodeVisitor\NameResolver;
use PhpParser\NodeVisitor\ParentConnectingVisitor;
use PhpParser\ParserFactory;
use PhpParser\PrettyPrinter\Standard;
use ReflectionClass;
use ReflectionException;
use ReflectionNamedType;
use Throwable;

/**
 * Reads this app's own source for the API reference: which methods a route can reach, and what a
 * piece of their code says, such as a list of validation rules. It runs only while the document is
 * made, in development.
 */
final class AppCode
{
    /** @var array<string, list<ClassLike>> the classes in each parsed file */
    private array $files = [];

    /** @var array<string, AppMethod|null> */
    private array $methods = [];

    /** @var array<string, list<AppCall>> */
    private array $calls = [];

    private NodeFinder $finder;

    public function __construct()
    {
        $this->finder = new NodeFinder;
    }

    /** The name of the method a piece of code calls, or null when it calls none by name. */
    public static function calledName(?Node $node): ?string
    {
        $calls = $node instanceof Expr\MethodCall || $node instanceof Expr\NullsafeMethodCall || $node instanceof Expr\StaticCall;

        return $calls && $node->name instanceof Node\Identifier ? $node->name->name : null;
    }

    /** The words of a PHPDoc comment on one line. */
    public static function comment(string $phpDoc): string
    {
        return Str::squish((string) preg_replace('/^\s*\/?\*+\/?|\*\/\s*$/m', '', $phpDoc));
    }

    /**
     * A method as an object of this class runs it, also when a trait or a parent class declares it.
     */
    public function method(string $class, string $name): ?AppMethod
    {
        return $this->methods["$class::$name"] ??= $this->find($class, $name);
    }

    /**
     * Every method of this app that a method can run, itself first.
     *
     * @return list<AppMethod>
     */
    public function reachableFrom(AppMethod $method): array
    {
        $reached = [];
        $waiting = [$method];
        while ($next = array_shift($waiting)) {
            if (isset($reached[$next->id()])) {
                continue;
            }
            $reached[$next->id()] = $next;
            foreach ($this->callsIn($next) as $call) {
                $waiting[] = $call->target;
            }
        }

        return array_values($reached);
    }

    /** @return list<Expr\CallLike> the calls a method makes, to our code or not; `$this->x(...)` only names one */
    public function callNodesIn(AppMethod $method): array
    {
        return $this->finder->find([$method->node], fn (Node $node): bool => $node instanceof Expr\CallLike && ! $node->isFirstClassCallable());
    }

    /** @return list<AppCall> */
    public function callsIn(AppMethod $method): array
    {
        return $this->calls[$method->id()] ??= $this->findCalls($method);
    }

    /**
     * What an expression of a method is worth, with empty stand-ins for what only a real request knows.
     * The database is one of them: no query of the expression is sent to it.
     *
     * @throws Throwable when it cannot be worked out without a real request
     */
    public function value(Expr $expression, AppMethod $method): mixed
    {
        $variables = [];
        foreach ($this->finder->findInstanceOf([$expression], Expr\Variable::class) as $variable) {
            if (is_string($variable->name) && $variable->name !== 'this' && ! array_key_exists($variable->name, $variables)
                && ! $this->isDeclaredInside($variable->name, $expression)) {
                $variables[$variable->name] = $this->variable($variable->name, $expression, $method);
            }
        }
        $code = 'return '.(new Standard)->prettyPrintExpr($expression).';';
        $run = function () use ($variables, $code): mixed {
            extract($variables);

            return eval($code); // our own source, read from the file above
        };
        // Reading a property of something a real request would have gives null here instead of a warning.
        $reporting = error_reporting(E_ERROR);
        try {
            $value = null;
            DB::pretend(function () use ($run, $method, &$value): void {
                $value = $run->bindTo($method->instance(), $method->declaredIn)();
            });

            return $value;
        } finally {
            error_reporting($reporting);
        }
    }

    /**
     * The expression a variable was last given before this point of the method, if there is one.
     */
    public function assignedTo(string $variable, Node $before, AppMethod $method): ?Expr
    {
        $assigned = null;
        foreach ($this->finder->findInstanceOf([$method->node], Expr\Assign::class) as $assign) {
            if ($assign->var instanceof Expr\Variable && $assign->var->name === $variable
                && $assign->getEndFilePos() < $before->getStartFilePos()) {
                $assigned = $assign->expr;
            }
        }

        return $assigned;
    }

    /**
     * Whether a method comes to this point only in some cases of a good request: inside an `if`, or
     * after one that answers early for what the request holds.
     */
    public function isPartOfCases(Node $point): bool
    {
        for ($node = $point; $parent = $node->getAttribute('parent'); $node = $parent) {
            if ($parent instanceof Stmt\If_ && $node !== $parent->cond || $parent instanceof Stmt\ElseIf_ && $node !== $parent->cond || $parent instanceof Stmt\Else_) {
                return true;
            }
            foreach ($parent->stmts ?? [] as $earlier) {
                if ($earlier === $node) {
                    break;
                }
                if ($earlier instanceof Stmt\If_ && $this->finder->findFirstInstanceOf($earlier->stmts, Stmt\Return_::class)
                    && $this->finder->findFirst([$earlier->cond], fn (Node $part): bool => in_array(self::calledName($part), ['has', 'filled', 'missing', 'input', 'query', 'boolean'], true))) {
                    return true;
                }
            }
        }

        return false;
    }

    /** @return class-string|null the app class an expression is an object of */
    public function classOf(Node $expression, AppMethod $method): ?string
    {
        if ($expression instanceof Expr\Variable && $expression->name === 'this') {
            return $method->class;
        }
        if ($expression instanceof Expr\Variable && is_string($expression->name)) {
            $type = $this->parameterType($expression->name, $expression);
            if ($type instanceof Node\Name) {
                return $type->toString();
            }
            $assigned = $this->assignedTo($expression->name, $expression, $method);

            return $assigned ? $this->classOf($assigned, $method) : null;
        }
        if ($expression instanceof Expr\New_ && $expression->class instanceof Node\Name) {
            return $this->className($expression->class, $method);
        }
        if ($expression instanceof Expr\FuncCall && $expression->name instanceof Node\Name
            && in_array($expression->name->getLast(), ['app', 'resolve'], true)
            && ($expression->args[0]->value ?? null) instanceof Expr\ClassConstFetch
            && $expression->args[0]->value->class instanceof Node\Name) {
            return $this->className($expression->args[0]->value->class, $method);
        }
        if ($expression instanceof Expr\PropertyFetch && $expression->name instanceof Node\Identifier
            && $owner = $this->classOf($expression->var, $method)) {
            try {
                $type = (new ReflectionClass($owner))->getProperty($expression->name->name)->getType();
            } catch (ReflectionException) {
                return null;
            }

            return $type instanceof ReflectionNamedType && ! $type->isBuiltin() ? $type->getName() : null;
        }

        return null;
    }

    private function find(string $class, string $name): ?AppMethod
    {
        try {
            $reflection = (new ReflectionClass($class))->getMethod($name);
        } catch (ReflectionException) {
            return null;
        }
        $file = $reflection->getFileName();
        if (! $file || ! str_starts_with($file, app_path().DIRECTORY_SEPARATOR)) {
            return null;
        }
        foreach ($this->classesIn($file) as $classLike) {
            foreach ($classLike->getMethods() as $node) {
                if ($node->getStartLine() <= $reflection->getStartLine() && $node->getEndLine() >= $reflection->getEndLine()
                    && $node->name->toLowerString() === strtolower($reflection->name)) {
                    return new AppMethod($class, $reflection->class, $reflection->name, $node);
                }
            }
        }

        return null;
    }

    /** @return list<ClassLike> */
    private function classesIn(string $file): array
    {
        return $this->files[$file] ??= (function () use ($file): array {
            $traverser = new NodeTraverser(new NameResolver, new ParentConnectingVisitor);
            $nodes = $traverser->traverse((new ParserFactory)->createForHostVersion()->parse((string) file_get_contents($file)) ?? []);

            return $this->finder->findInstanceOf($nodes, ClassLike::class);
        })();
    }

    /** @return list<AppCall> */
    private function findCalls(AppMethod $method): array
    {
        $calls = [];
        foreach ($this->finder->find([$method->node], fn (Node $node): bool => $node instanceof Expr\CallLike && ! $node instanceof Expr\New_) as $call) {
            $name = self::calledName($call);
            if ($name === null) {
                continue;
            }
            $class = $call instanceof Expr\StaticCall
                ? ($call->class instanceof Node\Name ? $this->className($call->class, $method) : null)
                : $this->classOf($call->var, $method);
            if ($class && $target = $this->method($class, $name)) {
                $calls[] = new AppCall($call, $target);
            }
        }

        return $calls;
    }

    private function className(Node\Name $name, AppMethod $method): ?string
    {
        return match ($name->toLowerString()) {
            'self', 'static' => $method->class,
            'parent' => get_parent_class($method->class) ?: null,
            default => $name->toString(),
        };
    }

    private function isDeclaredInside(string $variable, Expr $expression): bool
    {
        foreach ($this->finder->findInstanceOf([$expression], FunctionLike::class) as $function) {
            foreach ($function->getParams() as $parameter) {
                if ($parameter->var instanceof Expr\Variable && $parameter->var->name === $variable) {
                    return true;
                }
            }
        }

        return false;
    }

    private function variable(string $name, Node $at, AppMethod $method): mixed
    {
        if ($assigned = $this->assignedTo($name, $at, $method)) {
            try {
                return $this->value($assigned, $method);
            } catch (Throwable) {
                return null; // for example a record that only a real request can find
            }
        }
        $type = $this->parameterType($name, $at);
        if ($type instanceof Node\Name) {
            $class = $type->toString();

            return match (true) {
                is_a($class, Request::class, true) => new Request,
                is_a($class, Model::class, true) => new $class,
                default => app($class),
            };
        }

        return $type instanceof Node\Identifier
            ? match ($type->name) {
                'int' => 0, 'float' => 0.0, 'string' => '', 'array' => [], 'bool' => false, default => null,
            }
        : null;
    }

    /** The type of a parameter of the functions around a point of the code. */
    private function parameterType(string $name, Node $at): ?Node
    {
        for ($node = $at; $node; $node = $node->getAttribute('parent')) {
            if (! $node instanceof FunctionLike) {
                continue;
            }
            foreach ($node->getParams() as $parameter) {
                if ($parameter->var instanceof Expr\Variable && $parameter->var->name === $name) {
                    return $parameter->type instanceof Node\NullableType ? $parameter->type->type : $parameter->type;
                }
            }
        }

        return null;
    }
}
